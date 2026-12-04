#!/usr/bin/env ruby
# frozen_string_literal: true
#
# Runs in CI after `npx cap add ios` has generated ios/App/App.xcodeproj.
# Sets bundle ID, manual App Store signing, version + build number,
# iPhone-only, and the export-compliance flag, so nobody has to open Xcode.

require 'xcodeproj'
require 'json'

ROOT = File.expand_path('..', __dir__)
PROJECT_PATH = File.join(ROOT, 'ios/App/App.xcodeproj')
BUNDLE_ID = 'dev.macless.paddleparty'
PROFILE_NAME = 'Paddle Party App Store'
MIN_IOS = '16.2' # Live Activities (Lock Screen / Dynamic Island / Watch Smart Stack) need 16.2
EXT_NAME = 'LiveScoreWidget'
EXT_BUNDLE_ID = 'dev.macless.paddleparty.LiveScore'
EXT_PROFILE_NAME = 'Open Play Pal LiveScore App Store'
require 'fileutils'
APPLE_TEAM_ID = ENV.fetch('APPLE_TEAM_ID', '8N6W89UUA5')
BUILD_NUMBER = ENV.fetch('BUILD_NUMBER', '1')
APP_VERSION = JSON.parse(File.read(File.join(ROOT, 'package.json'))).fetch('version', '1.0.0')

abort "Xcode project not found at #{PROJECT_PATH}. Run `npx cap add ios` first." unless File.exist?(PROJECT_PATH)

project = Xcodeproj::Project.open(PROJECT_PATH)
app_target = project.targets.find { |t| t.name == 'App' }
abort 'Could not find the "App" target.' unless app_target

app_target.build_configurations.each do |config|
  s = config.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = BUNDLE_ID
  s['CODE_SIGN_STYLE'] = 'Manual'
  s['CODE_SIGN_IDENTITY'] = 'Apple Distribution'
  s['DEVELOPMENT_TEAM'] = APPLE_TEAM_ID
  s['PROVISIONING_PROFILE_SPECIFIER'] = PROFILE_NAME
  s['CURRENT_PROJECT_VERSION'] = BUILD_NUMBER
  s['MARKETING_VERSION'] = APP_VERSION
  s['TARGETED_DEVICE_FAMILY'] = '1' # iPhone only: no iPad screenshots needed
  s['IPHONEOS_DEPLOYMENT_TARGET'] = MIN_IOS
end
# Apple requires iOS 15+ deployment targets from April 2027 (ITMS-90068).
project.build_configurations.each { |c| c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = MIN_IOS }

project.root_object.attributes['TargetAttributes'] ||= {}
project.root_object.attributes['TargetAttributes'][app_target.uuid] ||= {}
project.root_object.attributes['TargetAttributes'][app_target.uuid]['ProvisioningStyle'] = 'Manual'
project.root_object.attributes['TargetAttributes'][app_target.uuid]['DevelopmentTeam'] = APPLE_TEAM_ID
# ---------- Live score: native plugin + widget extension ----------
native = File.join(ROOT, 'native')
app_dir = File.join(ROOT, 'ios/App/App')
ext_dir = File.join(ROOT, 'ios/App', EXT_NAME)
FileUtils.mkdir_p(ext_dir)
FileUtils.cp(File.join(native, 'App/LiveScorePlugin.swift'), app_dir)
FileUtils.cp(File.join(native, 'App/MainViewController.swift'), app_dir)
FileUtils.cp(File.join(native, 'Shared_LiveScoreAttributes.swift'), File.join(app_dir, 'LiveScoreAttributes.swift'))
FileUtils.cp(File.join(native, 'LiveScoreWidget/LiveScoreWidget.swift'), ext_dir)
FileUtils.cp(File.join(native, 'LiveScoreWidget/Info.plist'), ext_dir)

app_group = project.main_group.find_subpath('App', false) || project.main_group
add_src = lambda do |group, path, targets|
  ref = group.files.find { |f| f.path == File.basename(path) } || group.new_reference(File.basename(path))
  targets.each { |t| t.add_file_references([ref]) unless t.source_build_phase.files_references.include?(ref) }
  ref
end

ext_target = project.targets.find { |t| t.name == EXT_NAME }
unless ext_target
  ext_target = project.new_target(:app_extension, EXT_NAME, :ios, MIN_IOS, nil, :swift)
end
ext_group = project.main_group.find_subpath(EXT_NAME, false) || project.main_group.new_group(EXT_NAME, EXT_NAME)

add_src.call(app_group, 'LiveScorePlugin.swift', [app_target])
add_src.call(app_group, 'MainViewController.swift', [app_target])
add_src.call(app_group, 'LiveScoreAttributes.swift', [app_target, ext_target])
add_src.call(ext_group, 'LiveScoreWidget.swift', [ext_target])
ext_group.files.find { |f| f.path == 'Info.plist' } || ext_group.new_reference('Info.plist')

ext_target.build_configurations.each do |config|
  s = config.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = EXT_BUNDLE_ID
  s['PRODUCT_NAME'] = '$(TARGET_NAME)'
  s['INFOPLIST_FILE'] = "#{EXT_NAME}/Info.plist"
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
  s['CODE_SIGN_STYLE'] = 'Manual'
  s['CODE_SIGN_IDENTITY'] = 'Apple Distribution'
  s['DEVELOPMENT_TEAM'] = APPLE_TEAM_ID
  s['PROVISIONING_PROFILE_SPECIFIER'] = EXT_PROFILE_NAME
  s['CURRENT_PROJECT_VERSION'] = BUILD_NUMBER
  s['MARKETING_VERSION'] = APP_VERSION
  s['TARGETED_DEVICE_FAMILY'] = '1'
  s['IPHONEOS_DEPLOYMENT_TARGET'] = MIN_IOS
  s['SWIFT_VERSION'] = '5.0'
  s['SKIP_INSTALL'] = 'YES'
  s['APPLICATION_EXTENSION_API_ONLY'] = 'YES'
  s['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
  s['ENABLE_BITCODE'] = 'NO'
  s['ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME'] = ''
  s['ASSETCATALOG_COMPILER_WIDGET_BACKGROUND_COLOR_NAME'] = ''
end

# Embed the extension in the app and build it first.
embed = app_target.copy_files_build_phases.find { |p| p.name == 'Embed Foundation Extensions' } || app_target.new_copy_files_build_phase('Embed Foundation Extensions')
embed.dst_subfolder_spec = '13'
unless embed.files_references.include?(ext_target.product_reference)
  bf = embed.add_file_reference(ext_target.product_reference)
  bf.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
end
app_target.add_dependency(ext_target) unless app_target.dependencies.any? { |d| d.target == ext_target }

project.root_object.attributes['TargetAttributes'][ext_target.uuid] ||= {}
project.root_object.attributes['TargetAttributes'][ext_target.uuid]['ProvisioningStyle'] = 'Manual'
project.root_object.attributes['TargetAttributes'][ext_target.uuid]['DevelopmentTeam'] = APPLE_TEAM_ID

project.save

# The storyboard's root view controller becomes our subclass, which registers the plugin.
storyboard = File.join(app_dir, 'Base.lproj/Main.storyboard')
if File.exist?(storyboard)
  sb = File.read(storyboard)
  sb = sb.gsub(/customClass="CAPBridgeViewController" customModule="Capacitor"/, 'customClass="MainViewController" customModule="App" customModuleProvider="target"')
  File.write(storyboard, sb)
  abort 'Storyboard still uses CAPBridgeViewController' if sb.include?('customClass="CAPBridgeViewController"')
end

info_plist_path = File.join(ROOT, 'ios/App/App/Info.plist')
plist = Xcodeproj::Plist.read_from_path(info_plist_path)
plist['CFBundleDisplayName'] = 'Open Play Pal'
plist['ITSAppUsesNonExemptEncryption'] = false
plist['UIRequiresFullScreen'] = true
plist['NSSupportsLiveActivities'] = true
plist['UISupportedInterfaceOrientations'] = ['UIInterfaceOrientationPortrait']
plist.delete('UISupportedInterfaceOrientations~ipad')
Xcodeproj::Plist.write_to_path(plist, info_plist_path)

podfile_path = File.join(ROOT, 'ios/App/Podfile')
if File.exist?(podfile_path)
  pod = File.read(podfile_path).sub(/platform :ios, '[0-9.]+'/, "platform :ios, '#{MIN_IOS}'")
  File.write(podfile_path, pod)
end

puts "Configured #{BUNDLE_ID} v#{APP_VERSION} (#{BUILD_NUMBER}), profile '#{PROFILE_NAME}', team #{APPLE_TEAM_ID}"
