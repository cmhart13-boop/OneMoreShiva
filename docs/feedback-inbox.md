# Feedback inbox

Signed-in users can open **Share Feedback** from the top-right button in each app page header, including Settings. The same button is available inside the first league connection form. There is no floating feedback dock. The button keeps the same label when a draft is saved; the dialog title is **Share your feedback**. The form opens over the current page and can be minimized without navigating away. It accepts multiple topics and preserves the complete message, including line breaks, up to the displayed 20,000-character limit.

## Delivery and owner access

Submissions are stored in the existing Supabase project in `public.feedback_submissions`. They are not emailed. The app owner opens **Settings → Feedback Inbox** to read individual submissions. The private route is `/feedback-inbox`. The Settings link shows the unread count; inbox navigation is kept out of the page header. The inbox supports unread messages, search, category filters, pagination, and open/in-review/resolved/archived states. Archiving retains the original message.

The `feedback_owners` membership is seeded from the established confirmed owner account during the migration. Subsequent authorization uses its stable authenticated user ID. Client requests cannot create membership or obtain it through a profile name, email claim, or editable user metadata. Both server routes and database row-level policies restrict reading and workflow updates to this owner. Ordinary signed-in users cannot read submissions, including their own, through the inbox API or direct table access.

The submission function snapshots the sender's account name and email from `auth.users`; it does not accept client-supplied sender identity. Legacy accounts without a name can add it within the feedback modal before submitting. Original identity, topics, message, source screen/path, and optional league context are immutable through the app. They remain available if the sender later changes or deletes their account. Only read state and workflow status can be updated.

## Failed connections and drafts

The browser retains a draft per signed-in user in session storage. Minimizing the form, changing screens, or reloading the same tab preserves that draft. Closing the tab or clearing browser storage can remove an unsent draft; confirmed submissions are durable database records.

Every submission carries a random request ID. An identical retry returns the original database receipt instead of creating another message. A network timeout preserves and locks the original payload while **Confirm delivery** retries that same request. The form clears only after the server confirms a saved receipt. Explicit validation failures leave the draft available for correction. An account-change guard prevents a draft from being submitted under a different signed-in account.

## Deployment and verification

Apply the CLI-generated `feedback_inbox` migration before deploying the API/UI. This adds the tables, indexes, owner membership, protected submission function, and row-level policies. No new email service or server secret is required.

Validation lives in:

- `tests/backend/feedback-api.test.cjs`: authentication, ownership, full text, failure handling, input validation, and account-change guards.
- `supabase/tests/feedback_inbox.sql`: real database permissions, exact multiline persistence, trusted sender identity, retry deduplication, immutable originals, and anonymous/non-owner denial. Synthetic data is rolled back.
- `tests/mobile/feedback.spec.ts`: same-page submission, category selection, long messages, uncertain-delivery recovery, owner/non-owner inbox behavior, focus handling, and first-league connection access.

The unread badge on **Settings → Feedback Inbox** refreshes while the app is open. It is not a background push notification or an email delivery system.
