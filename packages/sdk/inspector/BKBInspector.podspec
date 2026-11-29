Pod::Spec.new do |spec|
  spec.name = 'BKBInspector'
  spec.version = '1.1.0'
  spec.summary = 'Optional development-only React Native inspector orientation.'
  spec.homepage = 'https://example.invalid/bkb-local-development'
  spec.license = { :type => 'Local development' }
  spec.author = 'BKB contributors'
  spec.source = { :http => 'https://example.invalid/bkb-local-development.tar.gz' }
  spec.ios.deployment_target = '11.0'
  spec.source_files = 'ios/*.{h,m}'
  spec.dependency 'React-Core'
end
