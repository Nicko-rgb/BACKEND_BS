import crypto from 'crypto';

const GRAPH_URL = 'https://graph.facebook.com/v25.0';

interface FacebookProfile {
    id: string;
    first_name?: string;
    last_name?: string;
    name?: string;
    email?: string;
}

const graphGet = async <T>(path: string, params: Record<string, string>): Promise<T> => {
    const response = await fetch(`${GRAPH_URL}/${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Facebook Graph API respondió ${response.status}`);
    return response.json() as Promise<T>;
};

/**
 * Verifica que el access token sea válido y emitido para esta app (debug_token) y devuelve el
 * perfil del usuario; null si no lo es. El correo solo viene si la cuenta lo tiene y lo compartió.
 */
export const verifyFacebookAccessToken = async (accessToken: string) => {
    const appId = process.env.FACEBOOK_APP_ID as string;
    const appSecret = process.env.FACEBOOK_APP_SECRET as string;

    const { data } = await graphGet<{ data?: { is_valid: boolean; app_id: string; user_id: string } }>('debug_token', {
        input_token: accessToken,
        access_token: `${appId}|${appSecret}`,
    });
    if (!data?.is_valid || data.app_id !== appId) return null;

    const profile = await graphGet<FacebookProfile>('me', {
        fields: 'id,first_name,last_name,name,email',
        access_token: accessToken,
        appsecret_proof: crypto.createHmac('sha256', appSecret).update(accessToken).digest('hex'),
    });
    return profile.id === data.user_id ? profile : null;
};
