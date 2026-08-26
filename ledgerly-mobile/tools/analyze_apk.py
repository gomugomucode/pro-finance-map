import sys
import os
import zipfile
import hashlib
import struct
import subprocess

def analyze_apk(apk_path):
    print("=" * 60)
    print(f"ANALYZING APK: {apk_path}")
    print("=" * 60)

    if not os.path.exists(apk_path):
        print(f"Error: File not found: {apk_path}")
        return

    # 1. File Size & SHA-256
    file_size_bytes = os.path.getsize(apk_path)
    file_size_mb = file_size_bytes / (1024 * 1024)
    with open(apk_path, "rb") as f:
        sha256 = hashlib.sha256(f.read()).hexdigest()

    print(f"File Size: {file_size_mb:.2f} MB ({file_size_bytes:,} bytes)")
    print(f"SHA-256:   {sha256}")
    print("-" * 60)

    # 2. AAPT Inspection
    aapt_path = r"C:\Users\Anupam Baral\Android\sdk\build-tools\34.0.0\aapt.exe"
    if os.path.exists(aapt_path):
        print("\n--- AAPT PERMISSIONS DUMP ---")
        res = subprocess.run([aapt_path, "dump", "permissions", apk_path], capture_output=True, text=True)
        print(res.stdout.strip())

        print("\n--- AAPT BADGING DUMP ---")
        res_badging = subprocess.run([aapt_path, "dump", "badging", apk_path], capture_output=True, text=True)
        for line in res_badging.stdout.splitlines():
            if any(k in line for k in ["package:", "sdkVersion:", "targetSdkVersion:", "uses-permission:", "application-label:"]):
                print(line)
    
    # 3. APK Signing Verification with apksigner
    apksigner_path = r"C:\Users\Anupam Baral\Android\sdk\build-tools\34.0.0\apksigner.bat"
    if os.path.exists(apksigner_path):
        print("\n--- APKSIGNER VERIFY ---")
        env = os.environ.copy()
        env["JAVA_HOME"] = r"C:\PROGRA~1\Android\ANDROI~1\jbr"
        res_sign = subprocess.run([apksigner_path, "verify", "--verbose", "--print-certs", apk_path], capture_output=True, text=True, env=env)
        print(res_sign.stdout.strip())
        if res_sign.stderr:
            print("STDERR:", res_sign.stderr.strip())

    # 4. ZIP Structure & ABI Inspection
    with zipfile.ZipFile(apk_path, 'r') as z:
        namelist = z.namelist()
        abis = set()
        for name in namelist:
            if name.startswith("lib/"):
                parts = name.split("/")
                if len(parts) > 1:
                    abis.add(parts[1])

        print("\n--- BUNDLED ABIs ---")
        print("Present ABIs:", sorted(list(abis)))

        # Check for Hermes bundle
        has_hermes = any("index.android.bundle" in name for name in namelist)
        print("Bundled JS/Hermes assets:", "Found" if has_hermes else "Not found")

    print("\n" + "=" * 60)
    print("ANALYSIS COMPLETE")
    print("=" * 60)

if __name__ == "__main__":
    if len(sys.argv) > 1:
        analyze_apk(sys.argv[1])
    else:
        print("Usage: python analyze_apk.py <path_to_apk>")
