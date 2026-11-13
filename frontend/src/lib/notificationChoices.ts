/** How an account wants to hear from the app. Mirrors backend NotificationChoices. */
export type NotificationChoices = { email: boolean; push: boolean; sms: boolean };

export type NotificationPreferences = NotificationChoices & { promptAnswered: boolean; hasMember: boolean; hasPhone: boolean };

export type ChoiceKey = keyof NotificationChoices | 'none';

export function isNothing(choices: NotificationChoices): boolean {
  return !choices.email && !choices.push && !choices.sms;
}

/** "Nu vreau să fiu anunțat" is not stored: it means every channel off; unticking it brings back the defaults. */
export function choicesAfterToggle(current: NotificationChoices, key: ChoiceKey, on: boolean): NotificationChoices {
  if (key === 'none') return on ? { email: false, push: false, sms: false } : { email: true, push: true, sms: current.sms };
  return { ...current, [key]: on };
}
