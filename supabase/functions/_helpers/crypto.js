const encodeLength = (length) => {
  if (length < 0x80) {
    return [length];
  }

  const bytes = [];
  let remaining = length;
  while (remaining > 0) {
    bytes.unshift(remaining & 0xff);
    remaining >>= 8;
  }

  return [0x80 | bytes.length, ...bytes];
};

const wrapPkcs1InPkcs8 = (pkcs1) => {
  const algorithmIdentifier = [
    0x30,
    0x0d,
    0x06,
    0x09,
    0x2a,
    0x86,
    0x48,
    0x86,
    0xf7,
    0x0d,
    0x01,
    0x01,
    0x01,
    0x05,
    0x00
  ];
  const version = [0x02, 0x01, 0x00];
  const octetString = [0x04, ...encodeLength(pkcs1.length), ...pkcs1];
  const body = [...version, ...algorithmIdentifier, ...octetString];
  return new Uint8Array([0x30, ...encodeLength(body.length), ...body]);
};

const textEncoder = new TextEncoder();

const base64UrlEncode = (value) => {
  const bytes = typeof value === 'string' ? textEncoder.encode(value) : value;
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
};

export const decodeBase64 = (value) => {
  const binary = atob(value.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
};

const pemToPkcs8 = (pem) => {
  const normalized = pem.replace(/\\n/g, '\n').replace(/\r/g, '')
    .trim();
  const match = normalized.match(/-----BEGIN ([^-]+)-----([\s\S]+?)-----END \1-----/);
  if (!match) {
    throw new Error('Invalid RSA private key PEM');
  }

  const bytes = decodeBase64(match[2]);
  if (match[1] === 'PRIVATE KEY') {
    return bytes;
  }

  if (match[1] === 'RSA PRIVATE KEY') {
    return wrapPkcs1InPkcs8(bytes);
  }

  throw new Error('Unsupported RSA private key format');
};

/**
 * Creates a short-lived RS256 JSON Web Token.
 *
 * @param {object} options
 * @param {string} options.issuer - `iss` claim value.
 * @param {string} options.privateKeyPem - PEM-encoded RSA private key.
 * @returns {Promise<string>}
 */
export const createRs256Jwt = async ({ issuer, privateKeyPem }) => {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(JSON.stringify({
    iat: now - 60,
    exp: now + 540,
    iss: issuer
  }));
  const signingInput = `${header}.${payload}`;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToPkcs8(privateKeyPem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    textEncoder.encode(signingInput)
  );

  return `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;
};
