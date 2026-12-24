Pod::Spec.new do |s|
  s.name = 'CixuWidgetBridge'
  s.version = '1.0.0'
  s.summary = 'Private on-device widget timeline bridge for Cixu'
  s.homepage = 'https://github.com/'
  s.author = 'Cixu'
  s.license = { :type => 'MITNC-1.0', :file => 'LICENSE' }
  s.source = { :path => '.' }
  s.platform = :ios, '16.4'
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'ExpoUI'
  s.frameworks = 'CoreML', 'WidgetKit'
  s.source_files = '*.swift'
  s.resource_bundles = { 'CixuMeaning' => ['Meaning/*'], 'CixuVoice' => ['Voice/*'] }
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
