# Simulator inspector orientation

Status: implemented for BKB-038. Native verification uses RN 0.70.15 on iOS 18.5
Simulator; the Expo 58 config-plugin transformation is checked separately.

## Decision

Use an optional, development-only Objective-C React Native bridge to read UIKit
interface orientation in the paired application. Keep it inside the SDK's optional
inspector directory as a local pod. Objective-C avoids introducing a Swift runtime
or modern native toolchain requirement into the legacy bridge integration. Generic
logging and Android inspection do not depend on the pod.

Read foreground window-scene orientation on the main queue. Where the application
has no active window scene, use the legacy application interface orientation.
Ambiguous active orientations and inactive applications report unavailable.
There are no observers, sensor subscriptions or additional SDK connections.

Interface orientation describes the displayed UI. Device orientation describes the
hardware; their landscape names are opposite. Use the measured UIKit value rather
than interpreting a device-rotation command as application orientation.
[Apple's interface-orientation documentation](https://developer.apple.com/documentation/uikit/uiinterfaceorientation).

The inspector geometry DTO adds optional `interfaceOrientation`. New desktops accept
legacy replies without it. Because older desktops validate strict reply objects,
upgrade the desktop and SDK together when enabling the native pod.

## Image normalization

`simctl screenshot` returns a natural portrait framebuffer on the verified Simulator,
including when its pixels contain a landscape application. It supplies no orientation
tag. Width and height cannot distinguish opposite landscape orientations.

| UIKit interface orientation | Clockwise PNG rotation |
| --------------------------- | ---------------------- |
| Portrait                    | 0 degrees              |
| Landscape left              | 90 degrees             |
| Landscape right             | 270 degrees            |
| Portrait upside down        | 180 degrees            |

Normalize the inspection PNG using macOS `/usr/bin/sips` in a child process.
This keeps image decoding and transformation off Electron's main thread without
adding an image library or private Simulator API. Source/destination PNGs retain
the existing 16 MiB and pixel limits. The operation has a four-second timeout,
cancellation and bounded tool output. It uses a private temporary directory and
removes it on success, cancellation and failure. The renderer receives only the
normalized frame with its original ownership and capture timestamp.

Measure geometry and orientation before capture and after normalization. Recheck
them before selecting or opening source. Opposite landscapes have equal dimensions,
so orientation is part of the comparison. It cannot prove that unchanged geometry
contains the same content; capture again after scrolling or navigation.

## Scope and verification

The native implementation is enclosed by `DEBUG`; compiler checks validate method
ranges, the 80-line policy and release exclusion. SDK artifact checks validate
production-off behavior, ES2015 output and TypeScript 3.8 declarations. These checks
do not establish a release-binary size or every RN/iOS architecture combination.

Native acceptance opens the expected JSX source through a real recorder CLI on
both landscape directions, rejects old portrait/opposite-landscape frames and
recovers after returning to portrait. Missing-pod legacy portrait support remains;
landscape asks for the optional pod. Periodic Preview still shows raw captures.
The orientation normalization applies to inspect mode. Physical iOS and Expo Go
remain unsupported, and Expo iOS binary execution remains unverified.

See [setup](../ELEMENT-INSPECTOR.md) and
`compatibility/inspector-editor-verification.json` for reproduction and evidence.
