const crypto = require("node:crypto");
const fs = require("node:fs");

const [operation, inputPath, outputPath] = process.argv.slice(2);
const magic = Buffer.from("WDS1");
const nonceLength = 12;
const tagLength = 16;

function getKey() {
  const encoded = process.env.WINDOWS_DESKTOP_STATE_ENCRYPTION_KEY;
  if (!encoded) {
    throw new Error("WINDOWS_DESKTOP_STATE_ENCRYPTION_KEY is required.");
  }
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) {
    throw new Error("WINDOWS_DESKTOP_STATE_ENCRYPTION_KEY must decode to exactly 32 bytes.");
  }
  return key;
}

if (!["encrypt", "decrypt"].includes(operation) || !inputPath || !outputPath) {
  throw new Error("Usage: windows-desktop-state.js <encrypt|decrypt> <input> <output>");
}

const key = getKey();
const input = fs.readFileSync(inputPath);

if (operation === "encrypt") {
  const nonce = crypto.randomBytes(nonceLength);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
  const ciphertext = Buffer.concat([cipher.update(input), cipher.final()]);
  const payload = Buffer.concat([magic, nonce, cipher.getAuthTag(), ciphertext]);
  fs.writeFileSync(outputPath, payload);
  console.log("Encrypted Windows profile archive.");
} else {
  if (input.length < magic.length + nonceLength + tagLength || !input.subarray(0, magic.length).equals(magic)) {
    throw new Error("Encrypted profile has an invalid or unsupported format.");
  }
  const nonceStart = magic.length;
  const tagStart = nonceStart + nonceLength;
  const ciphertextStart = tagStart + tagLength;
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    input.subarray(nonceStart, tagStart),
  );
  decipher.setAuthTag(input.subarray(tagStart, ciphertextStart));
  const plaintext = Buffer.concat([
    decipher.update(input.subarray(ciphertextStart)),
    decipher.final(),
  ]);
  fs.writeFileSync(outputPath, plaintext);
  console.log("Authenticated and decrypted Windows profile archive.");
}
