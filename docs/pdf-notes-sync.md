# Account PDF notes

Deploy the new callable after reviewing the Firebase target:

    firebase deploy --only functions:pdfPageNotes

The callable derives UID from request.auth, validates material/page and caps HTML at 100KB. Client cannot choose another account's UID. Read/save requests use the existing default Firebase Functions region.

Storage: private_pdf_notes/{uid}/materials/{materialId}/pages/{page}.
Existing Firestore rules are not in this repository. Before enabling production, ensure client access to this collection is denied (the Admin SDK callable does not require client permissions). An allow rule elsewhere can override a deny, so review overlapping wildcard rules:

    match /private_pdf_notes/{document=**} {
      allow read, write: if false;
    }

The editor autosaves after 700ms, flushes on page/panel changes, keeps local drafts on failure, and imports legacy plain-text notes when no server note exists. Browser shutdown may interrupt network writes; a surviving local draft is retried on the next open. Concurrent device edits use last-write-wins.

Deployment and live Firebase verification have not been performed.
