import LegalPage from "@/components/LegalPage";

export default function DmcaPage() {
  return (
    <LegalPage title="DMCA Takedown">
      <p>
        Copyright holders may request removal of allegedly infringing catalogue entries, streams, images, or downloads.
        Include the work being claimed, the LoopStream URL, your contact details, and a good-faith statement that the
        use is unauthorized.
      </p>
      <form className="legal-form">
        <input aria-label="Name" placeholder="Name or organization" />
        <input aria-label="Email" type="email" placeholder="Contact email" />
        <input aria-label="Affected URL" placeholder="Affected LoopStream URL" />
        <textarea aria-label="Claim details" placeholder="Describe the claim and requested action" rows={6} />
        <button type="button">Prepare Request</button>
      </form>
    </LegalPage>
  );
}
