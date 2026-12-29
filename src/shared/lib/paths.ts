// The site may be served under a sub-path (e.g. a GitHub Pages project site), so internal
// URLs are built from Astro's configured base instead of being hardcoded from the domain root.

// "/mazos-custom/" | "mazos-custom" → "/mazos-custom"; "/" → "" (no prefix).
function basePrefix(base: string): string {
	const trimmed = base.replace(/^\/+|\/+$/g, '');
	return trimmed ? `/${trimmed}` : '';
}

// Prefixes an internal path (optionally with query string or hash) with the site base.
export function withBase(path: string, base: string = import.meta.env.BASE_URL): string {
	const relative = path.replace(/^\/+/, '');
	return `${basePrefix(base)}/${relative}`;
}

// Inverse of withBase: the site-relative path, or null when the path is outside the base.
export function stripBase(path: string, base: string = import.meta.env.BASE_URL): string | null {
	const prefix = basePrefix(base);
	if (!prefix) return path;
	if (!path.startsWith(prefix)) return null;
	const rest = path.slice(prefix.length);
	if (rest === '' || rest === '/') return '/';
	if (rest.startsWith('/')) return rest;
	if (rest.startsWith('?') || rest.startsWith('#')) return `/${rest}`;
	return null;
}
