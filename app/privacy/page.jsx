import LegalPage from "@/components/LegalPage";

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy">
      <p>
        LoopStream uses catalogue requests, optional Firebase Authentication, optional Firestore favorites, cookies, and
        Google AdSense technologies to operate the site and support monetization.
      </p>
      <p>
        Visitors can use the catalogue without logging in. When users choose to create an account, account identifiers,
        notification preferences, watchlist items, and favorites may be stored with Firebase services.
      </p>
    </LegalPage>
  );
}
