// The design contains aspirational controls. Never simulate a successful write.
export const designOnly = [
 {id:'contact',area:'Overview',label:'Edit client contact details',reason:'The active-client profile has no contact-update operation. Applicant contact editing remains available in Onboarding.'},
 {id:'onboarding-note',area:'Onboarding',label:'Private onboarding note',reason:'There is no persisted onboarding-note field.'},
 {id:'followups',area:'Work desk',label:'Add follow-up',reason:'There is no task store for manually created follow-ups.'},
 {id:'snooze',area:'Work desk',label:'Snooze work',reason:'There is no persisted task snooze or reassignment operation.'},
 {id:'schedule-override',area:'Schedule',label:'Override workout date',reason:'The PWA applies client-approved schedule shifts; coach date overrides are not supported.'},
 {id:'schedule-undo',area:'Schedule',label:'Undo client schedule change',reason:'Undo exists in the client workflow. No administrator mutation is exposed.'},
 {id:'nutrition-weekdays',area:'Schedule',label:'Recurring nutrition weekdays',reason:'The plan model supports a default day and explicit dates, but no nutrition weekday rules.'},
 {id:'rir',area:'Training',label:'Repetitions in reserve',reason:'The logger stores RPE, not a separate repetitions-in-reserve prescription.'},
 {id:'cardio-heart-rate',area:'Current records',label:'Recorded cardio heart rate',reason:'Heart-rate targets can be prescribed. Cardio entries currently save minutes and activity, without measured heart rate.'},
 {id:'transcription',area:'Check-ins',label:'Generate voice transcript',reason:'Audio review is supported; automatic transcription is not.'},
 {id:'publication-note',area:'Programmes',label:'Publication note',reason:'Issued versions have a title, author and date, but no publication-note field in the PWA.'},
 {id:'document-message',area:'Documents',label:'Personal document message',reason:'Document invitations use fixed delivery templates; a per-invitation message field is not supported.'},
 {id:'plan-opened',area:'Overview',label:'Exact plan-opening time',reason:'The PWA records a seen version identifier; it does not record an opening timestamp.'},
 {id:'identity-record',area:'App access',label:'Record independent identity verification',reason:'Setup and recovery accept an identity check per action. No standalone identity-verification record exists.'},
 {id:'passkey-revoke',area:'App access',label:'Revoke individual passkey',reason:'The client can manage its own keys. Administrator key listing exists, but an administrator key-revoke operation does not.'},
 {id:'request-response',area:'Requests',label:'Send a plan-request decline explanation',reason:'Plan requests can be declined, but the operation has no persisted reply field. WhatsApp remains available separately.'},
 {id:'messages',area:'Work desk',label:'Send a general coaching message',reason:'There is no general in-app messaging service. Existing document delivery and manual WhatsApp tools remain available.'},
 {id:'shared-exercises',area:'Plan library',label:'Shared custom-exercise catalogue',reason:'Custom exercises are stored per client. There is no shared coach catalogue; use the selected client’s training editor.'},
 {id:'archive-recheck',area:'Settings',label:'Recheck Mac archive',reason:'Archive verification is supplied by Mac sync. The dashboard has no command to perform a remote recheck.'},
 {id:'global-defaults',area:'Settings',label:'Save business and delivery defaults',reason:'The design proposes editable business, fee, response-window and delivery defaults. These have no administrator settings operation.'}
];

export const preservedExtras = [
 ['App access / Documents','Manual WhatsApp verification links, passkey setup codes and document download codes'],
 ['Check-ins / Work desk','Manual WhatsApp preparation and explicit Mark as sent'],
 ['Onboarding / First conversations','Independent name/email checks, number verification and contact-outcome gates'],
 ['App access','Email and manual setup/recovery invitations, including private link copying'],
 ['Billing / Client account','Payment-update link revocation and retries of unfinished confirmed operations'],
 ['Billing / Export month','Accounting ZIP with optional invoice PDFs']
];
