// Oculta parte del correo: 'nicolas@gmail.com' → 'ni***@gmail.com'.
export const maskEmail = (email: string | null): string | null => {
    if (!email) return null;
    const [local, domain] = email.split('@');
    return `${local.slice(0, 2)}***@${domain}`;
};
