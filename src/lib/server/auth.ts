// Only signing in, first-time setup and the home-screen app shell are reachable
// without a session.
const PUBLIC = [
	/^\/login\/?$/,
	/^\/login\/passkey\/?$/,
	/^\/setup\/?$/,
	/^\/manifest\.webmanifest$/,
	/^\/service-worker\.js$/,
	/^\/icon[\w.-]*\.(png|svg)$/,
	/^\/apple-touch-icon\.png$/,
	/^\/favicon\.ico$/
];

export function isPublicPath(path: string): boolean {
	return PUBLIC.some((re) => re.test(path));
}
