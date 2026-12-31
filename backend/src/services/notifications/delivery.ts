import type { PushMessage } from '../PushService';
import type { MemberChange } from '../scheduleReconcile';
import type { VerificationPurpose } from '../../utils/verificationMessages';
import type { Rule } from '../approvalRules';

type Scope = {
  userId?: number;
  permission?: string;
  memberId?: number;
  ruleId?: Rule['id'];
};

export type Delivery = Scope & (
  | { channel: 'email'; to: string; subject: string; text: string; resetHash?: string; html?: string }
  | { channel: 'sms'; to: string; text: string; change?: MemberChange }
  | { channel: 'push'; userId: number; deviceId: number; message: PushMessage }
  | { channel: 'email' | 'sms'; challenge: string; purpose: VerificationPurpose }
);
