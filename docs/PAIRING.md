# SDK pairing and connection lifecycle

BKB-023 adds temporary LAN SDK access alongside the existing local listener.
Metro registration remains loopback-only. LAN SDK pairing does not attach a remote
Metro, infer a device, or prove ownership of an OS application/process.

## Local development

Register a workspace and copy its SDK setup from Connections. Its private project
token authenticates the local listener. BKB saves the randomly assigned loopback
port in private `sdk-listener.json`, so an SDK can reconnect after BKB restarts.
If that saved port is occupied, startup reports an error instead of silently moving
the SDK to another port. The file holds configuration, not diagnostic history.

## Temporary LAN access

In Connections, choose a private IPv4 interface and enter the actual native package
or bundle ID. Start LAN pairing, then Copy LAN setup into the application's local,
uncommitted development configuration. Follow the same development-only SDK guard
used for loopback setup. The device must be able to reach the displayed endpoint;
BKB does not open firewalls, configure routers, or advertise a discovery service.

LAN traffic uses **unencrypted `ws://`**. Only use a trusted development network.
Tokens and diagnostic content can be read by network observers. This feature does
not provide TLS or authenticated server identity. Do not expose the listener to the
Internet or use it for sensitive production traffic.

Each session:

- Binds to the explicitly selected private IPv4 address, never every host interface.
- Uses a separate random 256-bit token; the saved local project token is rejected.
- Authorizes one workspace/logical project and configured native application ID.
- Expires after 15 minutes. Stop, Replace, workspace removal, interface loss or
  BKB shutdown revokes its token and closes its sockets.
- Lives only in memory and is not restored after BKB restarts. Tokens are available
  to the trusted desktop process and Copy LAN setup, not to other connected SDKs.

Up to four workspaces can have LAN sessions concurrently, one session per workspace.
Each listener accepts up to 32 simultaneous sockets. Authentication must finish
within five seconds. A declared Expo Go workflow is rejected; bare React Native,
Expo prebuild and custom development clients use the same transport.

The application ID is an authenticated SDK declaration, not OS process evidence.
Native Logs and device operations still require their separate verified binding.
IPv6 LAN, public interface binding and Expo Go are outside this implementation.

## Reconnect and ownership

All local/LAN listeners share one owner per workspace/runtime nonce. A replacement
connection closes the previous socket; its late messages and close callbacks cannot
publish events or disconnect the replacement. Every successful socket handshake
gets a new connection generation. A transient reconnect retains the SDK runtime
nonce and event sequence so log deduplication continues; a new JS runtime obtains a
new nonce. Connection generations are visible in runtime identity details.

Authorization is checked on received frames and outbound tool commands. It expires
when the workspace registration or LAN lease is no longer current. Updated SDKs
negotiate session protocol 1: an application heartbeat every five seconds terminates
an unanswered connection at the following tick. Older diagnostic integrations keep
their existing heartbeat; old basic log-only clients remain accepted without a new
mandatory protocol field.

The SDK bounds its handshake wait to five seconds, ignores obsolete socket
callbacks, and retries transient disconnects with backoff capped at 30 seconds.
Policy close code 1008 stops retries. After a revoked/replaced/expired session, create
a new session and recreate the SDK integration with its new configuration.

## Verification and limits

`pnpm test:pairing-desktop` exercises the real agent, private-interface WebSocket
listener, SDK and Electron controls. Unit coverage includes separate credentials,
wrong app rejection, expiry, interface loss, local port persistence, restart reconnect,
cross-listener ownership, declared Expo Go rejection and obsolete socket callbacks.
The SDK artifact check retains ES2015 output and TypeScript 3.8 declaration coverage.

Desktop/host network evidence does not prove physical-device LAN connectivity on
all networks or every React Native minor. Existing RN 0.62, RN 0.70 and Expo fixtures
remain the only compatibility fixtures; their previous loopback/native evidence is
not relabelled as LAN verification. LAN reachability on physical devices remains an
environment-specific verification step.
