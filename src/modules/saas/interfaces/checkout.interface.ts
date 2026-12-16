import type { RegisterCompanyInput } from '../../companys/interfaces/company.interface';
import type { PaymentCardInput } from './subscription.interface';

// Alta pública desde el portal de reservas: el dueño toma el país de su empresa.
export interface CheckoutInput {
    company: RegisterCompanyInput['company'];
    owner: Omit<NonNullable<RegisterCompanyInput['owner']>, 'country_id'>;
    plan: NonNullable<RegisterCompanyInput['plan']>;
    card: PaymentCardInput;
    lead_uuid: string | null;
}

export interface CheckoutLeadInput {
    lead_uuid: string;
    last_step_reached: number | null;
    company_name: string | null;
    company_document: string | null;
    company_address: string | null;
    company_phone: string | null;
    country_id: number | null;
    ubigeo_id: number | null;
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    owner_phone: string | null;
    plan_public_id: string | null;
    billing_period: 'monthly' | 'yearly' | null;
    utm_source: string | null;
    utm_medium: string | null;
    utm_campaign: string | null;
    referrer: string | null;
    language: string | null;
    timezone: string | null;
    user_agent: string | null;
}
