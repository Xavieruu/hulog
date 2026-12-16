# Hulog event envelope v1

The public fields follow contracts/event.schema.json. Resolve the device's
trusted Ed25519 public key and the space epoch key outside the envelope.
Use a random 32-byte space key from libsodium's XChaCha20-Poly1305 keygen.
Never use the public fixture secrets in production.

Encode the following array as compact UTF-8 JSON for associated data.

    [version,space,event,device,actor,epoch,policyVersion,baseHead]

Keep baseHead as a decimal string. The payload is a compact UTF-8 JSON
object without a BOM. Preserve member order, use unique named fields,
use safe integers for numeric fields and decimal strings for amounts.
Use JS JSON.stringify or Dart jsonEncode spelling. Reject digit-only member names
at any level to prevent JS reordering. Limit nesting to 32 containers
including the root object. Numbers must use integer syntax and fit
within -9007199254740991 through 9007199254740991. Opening requires an identical round trip
through the decoder and encoder. Replay checks business rules separately.

Encrypt the payload with libsodium XChaCha20-Poly1305-IETF in combined
mode (ciphertext followed by the 16-byte tag). Generate a fresh random
24-byte nonce for every seal. Encode all binary fields as unpadded
base64url. Sign the compact UTF-8 JSON array below with Ed25519 detached.

    [version,space,event,device,actor,epoch,policyVersion,baseHead,nonce,ciphertext]

Validate structure and verify the signature before decrypting. A wrong
signer gives BAD_SIGNATURE. Failed authentication after a valid signature
gives BAD_TAG. Malformed plaintext gives INVALID_JSON.

## Test vectors

contracts/crypto.json contains public test keys and two fixed nonces.
The JS test regenerates vector 0 for Dart to open. Dart regenerates vector
1 for JS. Both tests compare the full ciphertext and signature. The bad
tag changes the last bit and carries a fresh valid signature. The wrong
signer used another key over the original message.

Run pnpm test at the workspace root and flutter test from apps/mobile.
The sodium 3 FFI binding requires native libsodium. Set HULOG_SODIUM
to its absolute path (default libsodium.so). On Windows x64 extract
libsodium/x64/Release/v143/dynamic/libsodium.dll from the
[official 1.0.22 archive](https://download.libsodium.org/libsodium/releases/libsodium-1.0.22-msvc.zip).
The tested archive SHA-256 was
3E03A726FAC4BC09CB61D8F29D658EF7A5ECA0811DE59082130414F7CA2E4279.
This host test does not package the native library for Android.
