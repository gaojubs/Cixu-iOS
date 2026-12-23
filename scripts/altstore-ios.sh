#!/bin/bash
# From a prebuilt Expo iOS tree on macOS. Signing is handled by AltStore.
set -euo pipefail
cd "$(dirname "$0")/.."
shopt -s nullglob
workspaces=(ios/*.xcworkspace)
if (( ${#workspaces[@]} != 1 )); then echo "Expected one CocoaPods workspace"; exit 1; fi
workspace="${workspaces[0]}"
scheme="$(basename "$workspace" .xcworkspace)"
root="$PWD"
mkdir -p "$root/build"
stage="$(mktemp -d "$root/build/iphone.XXXXXX")"
export NODE_BINARY="$(command -v node)"
export NODE_ENV=production
export RCT_NO_LAUNCH_PACKAGER=1
xcodebuild -quiet -workspace "$workspace" -scheme "$scheme" \
  -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' \
  -archivePath "$stage/Cixu.xcarchive" CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" COMPILER_INDEX_STORE_ENABLE=NO archive
apps=("$stage"/Cixu.xcarchive/Products/Applications/*.app)
if (( ${#apps[@]} != 1 )); then echo "Expected one device app"; exit 1; fi
app="${apps[0]}"
plist="$app/Info.plist"
test "$(plutil -extract CFBundleIdentifier raw "$plist")" = com.gaojunbo.cixu
test "$(plutil -extract DTPlatformName raw "$plist")" = iphoneos
binary="$(plutil -extract CFBundleExecutable raw "$plist")"
xcrun lipo -verify_arch arm64 "$app/$binary"
test -s "$app/main.jsbundle"
updates="$app/Expo.plist"
# Community builds use only the embedded JS bundle.
if test -s "$updates"; then
  test "$(plutil -extract EXUpdatesEnabled raw "$updates")" = false
fi
extension="$app/PlugIns/CixuWidgets.appex"
test "$(plutil -extract CFBundleIdentifier raw "$extension/Info.plist")" = com.gaojunbo.cixu.widgets
test "$(plutil -extract NSExtension.NSExtensionPointIdentifier raw "$extension/Info.plist")" = com.apple.widgetkit-extension
xcrun lipo -verify_arch arm64 "$extension/CixuWidgets"
test -s "$extension/CixuWidgetSamples.json"
# Catch a stale native project that still embeds the previous gallery.
pictures=("$extension"/*.webp)
if (( ${#pictures[@]} )); then echo "Unexpected WidgetKit artwork"; exit 1; fi
test -s "$app/Assets.car"
if LC_ALL=C grep -aq 'CixuTab_' "$app/Assets.car"; then echo "Unexpected legacy tab templates"; exit 1; fi
# AltStore learns the shared group from both Mach-O signatures before
# provisioning it for the user's team. No signing credentials leave the device.
for lib in "$app"/Frameworks/*.framework "$app"/Frameworks/*.dylib "$extension"/Frameworks/*.framework "$extension"/Frameworks/*.dylib; do
  codesign --force --sign - --timestamp=none "$lib"
done
# A second payload from the same device archive needs only the existing
# app identifier. No extension or application group on this variant.
for icon in CixuPlush CixuCeladon CixuChrome CixuWoodcut CixuMidnight; do
  plutil -extract "CFBundleIcons.CFBundleAlternateIcons.$icon" xml1 -o - "$plist" > /dev/null
done
single="$stage/standalone/Payload/$(basename "$app")"
mkdir -p "$single"
rsync -a --exclude='/PlugIns/' --exclude='/_CodeSignature/' "$app/" "$single/"
test ! -e "$single/PlugIns"
codesign --force --sign - --timestamp=none "$single"
ditto -c -k --norsrc --keepParent "$stage/standalone/Payload" "$root/build/Cixu-Icons.ipa"
unzip -tq "$root/build/Cixu-Icons.ipa"
for bundle in "$extension" "$app"; do
  codesign --force --sign - --timestamp=none --entitlements "$root/widgets/Widgets.entitlements" "$bundle"
  codesign --display --entitlements :- "$bundle" > "$stage/entitlements.plist"
  /usr/libexec/PlistBuddy -c "Print :com.apple.security.application-groups:0" "$stage/entitlements.plist" | grep -Fx 'group.com.gaojunbo.cixu'
done
mkdir "$stage/Payload"
ditto "$app" "$stage/Payload/$(basename "$app")"
ditto -c -k --norsrc --keepParent "$stage/Payload" "$stage/Cixu.ipa"
unzip -tq "$stage/Cixu.ipa"
mv "$stage/Cixu.ipa" "$root/build/Cixu.ipa"
