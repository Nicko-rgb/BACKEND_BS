import { OAuth2Client } from 'google-auth-library';

const client = new OAuth2Client();

// Verifica el ID token del botón de Google contra el Client ID de la app y devuelve su perfil
export const verifyGoogleIdToken = async (idToken: string) => {
    const ticket = await client.verifyIdToken({ idToken, audience: process.env.GOOGLE_CLIENT_ID as string });
    return ticket.getPayload();
};
