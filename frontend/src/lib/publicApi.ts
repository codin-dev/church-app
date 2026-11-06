import { ApiResponse } from '@/types';
import { API_BASE } from './apiBase';

async function readPublicResponse<T>(response: Response): Promise<ApiResponse<T>> {
  try {
    return await response.json();
  } catch {
    return {
      success: false,
      message: 'Serviciul este temporar indisponibil. Încercați din nou.',
    };
  }
}

export const publicApi = {
  sendCertificateVerificationCode: async (data: {
    channel: 'email' | 'phone';
    contact: string;
    purpose?: 'certificate' | 'account_claim';
  }): Promise<ApiResponse<{ challengeId: string; reused: boolean; resent?: boolean }>> => {
    const response = await fetch(`${API_BASE}/certificates/public/verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return readPublicResponse(response);
  },

  verifyCertificateContact: async (data: {
    challengeId: string;
    code: string;
  }): Promise<ApiResponse<{
    verificationToken: string;
    prefill: {
      applicantName: string;
      childName: string;
      childNames: string[];
      /** Boy (M) or girl (F) for the children whose records say */
      childGenders?: Record<string, 'M' | 'F'>;
    };
  }>> => {
    const response = await fetch(`${API_BASE}/certificates/public/verification/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return readPublicResponse(response);
  },

  getCertificateSchoolPrefill: async (data: {
    verificationToken: string;
    childName: string;
  }): Promise<ApiResponse<{ schoolName: string }>> => {
    const response = await fetch(`${API_BASE}/certificates/public/requests/school-prefill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return readPublicResponse(response);
  },

  submitPublicCertificateRequest: async (data: {
    verificationToken: string;
    certificateType: 'sunday_school' | 'sunday_school_initial';
    applicantName: string;
    /** One entry per child; each becomes a request of its own. */
    children: Array<{
      childName: string;
      schoolName: string;
      className: string;
      childGender?: 'M' | 'F';
      grades?: Array<{ date: string; grade: string }>;
    }>;
    privacyNoticeAccepted: boolean;
  }): Promise<ApiResponse<{ reference: number; references?: number[] }>> => {
    const response = await fetch(`${API_BASE}/certificates/public/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return readPublicResponse(response);
  },

  submitRegistration: async (data: {
    first_name: string;
    last_name: string;
    birth_date: string;
    gender: 'M' | 'F';
    marital_status?: string;
    email?: string;
    phone_number?: string;
    baptism_date?: string;
    baptism_church?: string;
    baptised_by?: string;
    address_city?: string;
    address_street?: string;
    address_street_no?: string;
    address_block_no?: string;
    address_stairway?: string;
    address_floor?: string;
    address_appartment_no?: string;
    spouse_name?: string;
    spouse_religion?: string;
    children?: { first_name: string; last_name: string; birth_date: string; gender: 'M' | 'F' }[];
    commitments_accepted: boolean;
    commitments_shown: string[];
    consent_accepted: boolean;
    notes?: string;
  }): Promise<ApiResponse<any>> => {
    const response = await fetch(`${API_BASE}/registrations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });

    return response.json();
  },

  submitBaptismRequest: async (data: {
    first_name: string;
    last_name: string;
    birth_date: string;
    birth_place: string;
    birth_county: string;
    residence_city: string;
    residence_address: string;
    phone: string;
    email?: string;
    baptism_date?: string;
    notes?: string;
    gdpr_consent: boolean;
  }): Promise<ApiResponse<any>> => {
    const response = await fetch(`${API_BASE}/baptism-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });

    return response.json();
  },
};
