import { fetch, getProxyAgent } from './fetch';

export interface iServicePrincipalToken {
	accessToken: string;
	expiresOn: number; // epoch milliseconds
}

// OAuth 2.0 client credentials flow
// https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-client-creds-grant-flow
export async function acquireServicePrincipalToken(
	authority: string, // e.g. https://login.microsoftonline.com/<tenantId>
	clientId: string,
	clientSecret: string,
	scope: string
): Promise<iServicePrincipalToken> {
	const endpoint = `${authority.replace(/\/+$/, "")}/oauth2/v2.0/token`;
	const body = new URLSearchParams({
		"grant_type": "client_credentials",
		"client_id": clientId,
		"client_secret": clientSecret,
		"scope": scope
	});

	const response = await fetch(endpoint, {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: body.toString(),
		agent: getProxyAgent()
	});

	const resultText = await response.text();
	let result: any = {};
	try {
		result = JSON.parse(resultText);
	}
	catch {
		// non-JSON error responses are handled below
	}

	if (!response.ok || !result.access_token) {
		throw new Error(result.error_description ?? result.error ?? `${response.status} ${response.statusText}`);
	}

	return {
		accessToken: result.access_token,
		expiresOn: Date.now() + Number(result.expires_in ?? 3600) * 1000
	};
}
