// Browser side of passkeys: sign in with one, or add this device as one.
import { b64url } from '$lib/b64url';

export async function signInWithPasskey(): Promise<'ok' | 'cancelled' | 'locked' | 'failed'> {
	try {
		const o = (await (await fetch('/login/passkey')).json()) as { challenge: string; rpId: string; ids: string[] };
		const cred = (await navigator.credentials.get({
			publicKey: {
				challenge: b64url.decode(o.challenge),
				rpId: o.rpId,
				allowCredentials: o.ids.map((id) => ({ type: 'public-key' as const, id: b64url.decode(id) })),
				userVerification: 'required',
				timeout: 60_000
			}
		})) as PublicKeyCredential | null;
		if (!cred) return 'cancelled';
		const r = cred.response as AuthenticatorAssertionResponse;
		const res = await fetch('/login/passkey', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				id: cred.id,
				clientDataJSON: b64url.encode(r.clientDataJSON),
				authenticatorData: b64url.encode(r.authenticatorData),
				signature: b64url.encode(r.signature)
			})
		});
		if (res.ok) return 'ok';
		return res.status === 429 ? 'locked' : 'failed';
	} catch {
		return 'cancelled';
	}
}

function deviceName(): string {
	const ua = navigator.userAgent;
	if (/iPhone/.test(ua)) return 'iPhone';
	if (/iPad/.test(ua)) return 'iPad';
	if (/Macintosh/.test(ua)) return 'Mac';
	if (/Android/.test(ua)) return 'Android phone';
	return 'This device';
}

/** Adds this device. Resolves to a message for the person, or null on success. */
export async function addPasskey(existingIds: string[]): Promise<string | null> {
	try {
		const o = (await (await fetch('/settings/passkey')).json()) as { challenge: string; rpId: string; userId: string };
		const cred = (await navigator.credentials.create({
			publicKey: {
				challenge: b64url.decode(o.challenge),
				rp: { name: 'Alfred', id: o.rpId },
				user: { id: b64url.decode(o.userId), name: 'Alfred', displayName: 'Alfred' },
				pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
				authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
				excludeCredentials: existingIds.map((id) => ({ type: 'public-key' as const, id: b64url.decode(id) })),
				attestation: 'none',
				timeout: 60_000
			}
		})) as PublicKeyCredential | null;
		if (!cred) return 'Cancelled.';
		const r = cred.response as AuthenticatorAttestationResponse;
		const key = r.getPublicKey();
		if (!key) return 'This device offers a kind of passkey Alfred cannot use.';
		const res = await fetch('/settings/passkey', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ id: cred.id, clientDataJSON: b64url.encode(r.clientDataJSON), publicKey: b64url.encode(key), alg: r.getPublicKeyAlgorithm(), name: deviceName() })
		});
		return res.ok ? null : ((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? 'Could not add it.';
	} catch (e) {
		if (e instanceof DOMException && e.name === 'InvalidStateError') return 'This device can already unlock Alfred.';
		if (e instanceof DOMException) return 'Cancelled.';
		return 'Could not add it.';
	}
}
