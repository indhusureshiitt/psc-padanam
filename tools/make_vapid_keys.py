"""Make a VAPID key pair for phone push notifications (run once).

    python tools/make_vapid_keys.py

- PUBLIC key  -> js/firebase-config.js  (vapidPublicKey = "…")
- PRIVATE key -> GitHub repository secret VAPID_PRIVATE_KEY  (keep it secret, never put it in a file in the repo)

Needs the free `cryptography` package:  python -m pip install cryptography
"""
import base64
import sys


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def main():
    try:
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric import ec
    except ImportError:
        print("The 'cryptography' package is not installed. Install it (free) and run this again:\n"
              "    python -m pip install cryptography\n"
              "    python tools/make_vapid_keys.py")
        sys.exit(1)

    key = ec.generate_private_key(ec.SECP256R1())
    private_raw = key.private_numbers().private_value.to_bytes(32, "big")
    public_raw = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)

    print("VAPID keys made.\n")
    print("1) PUBLIC key — paste into js/firebase-config.js as:")
    print(f'   export const vapidPublicKey = "{b64url(public_raw)}";\n')
    print("2) PRIVATE key — GitHub repo → Settings → Secrets and variables → Actions → New repository secret")
    print("   Name: VAPID_PRIVATE_KEY   Value:")
    print(f"   {b64url(private_raw)}\n")
    print("Keep the private key secret. If you make new keys later, everyone has to turn phone notifications on again.")


if __name__ == "__main__":
    main()
