/**
 * Every version of the words beside the choice about being emailed. The account keeps which version a
 * person was shown (`email_choices.wording`), so a version is never changed or removed: new words are
 * a new entry, and EMAIL_WORDING names it.
 */
export const EMAIL_WORDINGS = {
  "choptima-1": {
    label: "Email me about Barefoot apps",
    /** Beside the sign-in buttons. */
    signIn: "News about Barefoot Choptima, Blender, and Planner, sent to the email address you sign in with. This is on unless you turn it off. You can change it at any time in Account.",
    /** In Account, once signed in. */
    account: "News about Barefoot Choptima, Blender, and Planner. This applies to all three apps.",
  },
} as const;

export type EmailWording = keyof typeof EMAIL_WORDINGS;
export const EMAIL_WORDING: EmailWording = "choptima-1";
