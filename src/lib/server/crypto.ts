// Web Crypto helpers: HMAC for the session cookie, PBKDF2 for the passcode.

const enc = new TextEncoder();

export function toHex(bytes: ArrayBuffer | Uint8Array): string {
	return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
	const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
	for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	return out;
}

export async function hmacHex(secret: string, message: string): Promise<string> {
	const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
	return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

/** Constant-time string compare. */
export function timingSafeEqual(a: string, b: string): boolean {
	const ab = enc.encode(a);
	const bb = enc.encode(b);
	let diff = ab.length ^ bb.length;
	const len = Math.max(ab.length, bb.length);
	for (let i = 0; i < len; i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
	return diff === 0;
}

const PBKDF2_ITERATIONS = 100_000;

/** PBKDF2-SHA256, 32 bytes, hex. A new random salt unless one is given. */
export async function hashPasscode(passcode: string, salt?: string): Promise<{ hash: string; salt: string }> {
	const s = salt ?? toHex(crypto.getRandomValues(new Uint8Array(16)));
	const key = await crypto.subtle.importKey('raw', enc.encode(passcode), 'PBKDF2', false, ['deriveBits']);
	const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(s), iterations: PBKDF2_ITERATIONS }, key, 256);
	return { hash: toHex(bits), salt: s };
}

export async function checkPasscode(passcode: string, hash: string | null, salt: string | null): Promise<boolean> {
	if (!hash || !salt) return false;
	return timingSafeEqual((await hashPasscode(passcode, salt)).hash, hash);
}
