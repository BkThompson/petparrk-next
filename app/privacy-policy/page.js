"use client";

import Link from "next/link";

const EFFECTIVE_DATE = "December 13, 2026";
const CONTACT_EMAIL = "legal@nehalyn.com";
const COMPANY_ADDRESS = "[Company Address], Oakland, California";

export default function PrivacyPolicy() {
  return (
    <>
      <style>{`.legal-body { background: var(--color-cream); padding: 48px 0 96px; }
        .legal-page-title { margin-bottom: 48px; padding-bottom: 32px; border-bottom: 1px solid var(--color-border-strong); }
        .legal-eyebrow { font-size: 11px; font-weight: 700; letter-spacing: 0.10em; text-transform: uppercase; color: var(--color-muted); margin-bottom: 10px; font-family: var(--font-urbanist,'Urbanist',sans-serif); }
        .legal-h1 { font-size: clamp(24px,3vw,34px); font-weight: 800; color: var(--color-navy-dark); margin: 0 0 10px; font-family: var(--font-urbanist,'Urbanist',sans-serif); letter-spacing: -0.025em; line-height: 1.15; }
        .legal-date { font-size: 14px; font-weight: 500; color: var(--color-ink); margin: 0; }
        .legal-section { margin-bottom: 44px; }
        .legal-h2 { font-size: 16px; font-weight: 700; color: var(--color-navy-dark); text-transform: uppercase; letter-spacing: 0.10em; margin: 0 0 16px; font-family: var(--font-urbanist,'Urbanist',sans-serif); padding-bottom: 8px; }
        .legal-h3 { font-size: 17px; font-weight: 700; color: var(--color-navy-dark); margin: 24px 0 10px; font-family: var(--font-urbanist,'Urbanist',sans-serif); }
        .legal-p { font-size: 16px; font-weight: 500; color: var(--color-ink); line-height: 1.85; margin: 0 0 14px; }
        .legal-caps { font-size: 15px; color: var(--color-ink); line-height: 1.8; font-weight: 600; margin: 0 0 14px; }
        .legal-ul { margin: 10px 0 16px 22px; padding: 0; }
        .legal-ul li { font-size: 16px; font-weight: 500; color: var(--color-ink); line-height: 1.85; margin-bottom: 8px; }
        .legal-divider { height: 1px; background: var(--color-border-strong); margin: 44px 0; }
        .legal-notice-box { background: var(--color-white); border: 1px solid var(--color-border-strong); border-radius: 12px; padding: 24px 28px; margin-bottom: 32px; }
        .legal-notice-box p { font-size: 16px; color: var(--color-ink); line-height: 1.85; margin: 0; }
        .legal-link { color: var(--color-terracotta-700); font-weight: 600; text-decoration: none; }
        @media (hover: hover) { .legal-link:hover { text-decoration: underline; } }
        @media(max-width:768px) { .legal-body { padding: 40px 0 80px; } }
`}</style>

      <div className="legal-body">
        <div className="pp-container-text">
          <div className="legal-page-title">
            <p className="legal-eyebrow">Legal</p>
            <h1 className="legal-h1">Privacy Policy</h1>
            <p className="legal-date">Effective Date: {EFFECTIVE_DATE}</p>
          </div>

          {/* 1 */}
          <div className="legal-section">
            <h2 className="legal-h2">1. Scope and Who We Are</h2>
            <p className="legal-p">
              Nehalyn, LLC ("Nehalyn," "we," "us," or "our") operates the
              Nehalyn platform, including our website and any associated
              applications or services (collectively, the "Service"). This
              Privacy Policy describes how we collect, use, disclose, and
              protect personal information when you access or use the Service.
            </p>
            <p className="legal-p">
              By using the Service, you acknowledge that you have read and
              understood this Privacy Policy. If you do not agree with our
              practices, please do not use the Service.
            </p>
            <p className="legal-p">
              Nehalyn is not a veterinary clinic, healthcare provider, or
              medical practice. Nothing in the Service constitutes veterinary or
              medical advice, diagnosis, or treatment.
            </p>
          </div>

          <div className="legal-divider" />

          {/* 2 */}
          <div className="legal-section">
            <h2 className="legal-h2">2. Information We Collect</h2>
            <h3 className="legal-h3">2.1 Information You Provide Directly</h3>
            <p className="legal-p">
              We collect information you provide when you create an account, use
              our features, or contact us, including:
            </p>
            <ul className="legal-ul">
              <li>
                Account and contact information, such as your name, email
                address, and password credentials;
              </li>
              <li>
                Pet profile information, such as your pet's name, species,
                breed, age, weight, and photographs;
              </li>
              <li>
                Health records and notes you choose to enter, including
                veterinary visit summaries, vaccination records, and
                medications;
              </li>
              <li>
                Symptom checker inputs, including descriptions of your pet's
                symptoms, behavior, and relevant history;
              </li>
              <li>
                Price submissions, including veterinary service prices and
                optional receipt uploads you submit to our community pricing
                database;
              </li>
              <li>
                Communications you send to us, including support requests and
                feedback.
              </li>
              <li className="legal-li">
                Content you choose to publish. If you create a shareable pet
                card, care card, or similar link, the information you place on
                it — which may include your pet's name, photograph, species,
                breed, age, and any notes you add — becomes accessible to anyone
                who has the link. Shared links are not password protected, and
                anyone the link is forwarded to can view them. You can stop
                sharing at any time.
              </li>
            </ul>
            <h3 className="legal-h3">
              2.2 Information Collected Automatically
            </h3>
            <p className="legal-p">
              When you use the Service, we automatically collect certain
              technical information, including:
            </p>
            <ul className="legal-ul">
              <li>
                Device information, such as IP address, browser type and
                version, operating system, and device identifiers;
              </li>
              <li>
                Usage data, such as pages visited, features used, session
                duration, and click activity;
              </li>
              <li>
                Approximate geographic location derived from your IP address,
                used to surface relevant local veterinary information.
              </li>
              <li className="legal-li">
                A one-way cryptographic hash of your IP address, stored when you
                use the symptom checker without an account. We do not store the
                address itself, and the hash cannot be reversed to recover it.
                It exists only to count how many free checks have come from one
                connection, so the free allowance can be applied fairly. See
                Section 6 for how long it is kept.
              </li>
              <li className="legal-li">
                A record of when you load vet prices while signed in, including
                which clinic price lists you open. We use it only to apply fair-use limits on price
                lookups and to detect and prevent automated copying of our
                pricing data. See Section 6 for how long it is kept.
              </li>
            </ul>
            <h3 className="legal-h3">2.3 Information from Third Parties</h3>
            <p className="legal-p">
              If you choose to sign in through a third-party authentication
              service (such as Google), we receive basic profile information
              from that service consistent with your privacy settings on that
              platform.
            </p>
            <h3 className="legal-h3">2.4 Cookies and Similar Technologies</h3>
            <p className="legal-p">
              <strong>
                We do not use advertising cookies, and we do not track you
                across other websites.
              </strong>{" "}
              The Service sets a small number of cookies and similar browser
              storage, and every one of them is strictly necessary for the site
              to work. We do not use cookies to build a profile of you or to
              serve you advertising, here or anywhere else.
            </p>
            <p className="legal-p">What we set, and why:</p>
            <ul className="legal-ul">
              <li className="legal-li">
                <strong>Signing you in.</strong> When you create an account or
                log in, our authentication provider stores a session cookie so
                the Service knows it is still you as you move between pages.
                Without it you would be signed out on every click. Signing out
                clears it.
              </li>
              <li className="legal-li">
                <strong>Keeping you signed in on this device.</strong> Your
                browser stores the information needed to restore your session
                when you return, so you are not asked to log in each visit.
              </li>
              <li className="legal-li">
                <strong>Blocking automated abuse.</strong> Cloudflare Turnstile
                may set a cookie as part of distinguishing people from bots when
                you create an account or use the symptom checker without one.
                This is described in Section 4.2. It is not used for advertising
                and does not follow you to other sites.
              </li>
              <li className="legal-li">
                <strong>Small conveniences.</strong> Some pages remember a
                preference in your browser — a filter you chose, a panel you
                collapsed — so the page looks the same when you come back. This
                information stays on your device and is never sent to us.
              </li>
            </ul>
            <p className="legal-p">
              <strong>Analytics.</strong> We measure how the Service is used so
              we can improve it, and we have configured our analytics so that it
              does not set a cookie or assign you a persistent identifier.
              Measurement is not linked to you across visits.
            </p>
            <p className="legal-p">
              Because everything above is strictly necessary to deliver the
              Service you asked for, we do not show a cookie consent banner. If
              we ever introduce cookies that are not strictly necessary — for
              advertising, for example, or for tracking across sites — we will
              update this Policy and provide the choices required by law before
              those cookies are set. See Section 4.5.
            </p>
            <p className="legal-p">
              Most browsers let you block or delete cookies in their settings.
              Blocking the ones described above will stop you being able to sign
              in and may prevent parts of the Service from working.
            </p>
          </div>

          <div className="legal-divider" />

          {/* 3 */}
          <div className="legal-section">
            <h2 className="legal-h2">3. How We Use Your Information</h2>
            <p className="legal-p">
              We use the information we collect for the following purposes:
            </p>
            <ul className="legal-ul">
              <li>
                To provide, operate, and maintain the Service, including your
                pet profile, health records, symptom checker, and access to the
                veterinary pricing database;
              </li>
              <li>
                To personalize your experience, including surfacing relevant
                veterinary listings based on your location;
              </li>
              <li>
                To process and display community-submitted pricing data, which
                you voluntarily contribute to the platform;
              </li>
              <li>
                To communicate with you regarding your account, updates to the
                Service, and responses to your inquiries;
              </li>
              <li>
                To detect, investigate, and prevent fraud, abuse, and security
                incidents;
              </li>
              <li>
                To analyze aggregate usage patterns and improve the Service;
              </li>
              <li>To comply with applicable legal obligations.</li>
            </ul>
            <p className="legal-p">
              We do not use your pet's health information, symptom checker
              inputs, or personally identifiable data to deliver targeted
              advertising to you or third parties.
            </p>
          </div>

          <div className="legal-divider" />

          {/* 4 */}
          <div className="legal-section">
            <h2 className="legal-h2">4. How We Share Your Information</h2>
            <h3 className="legal-h3">
              4.1 We Do Not Sell Your Personal Information
            </h3>
            <p className="legal-p">
              Nehalyn does not sell your personal information to third parties.
              We do not share your individually identifiable information with
              advertisers, data brokers, or marketing platforms.
            </p>
            <h3 className="legal-h3">4.2 Service Providers</h3>
            <p className="legal-p">
              We share personal information with third-party service providers
              who assist us in operating the Service, including hosting
              infrastructure, database and authentication services, analytics,
              and email delivery. These providers are contractually obligated to
              use your information solely to perform services on our behalf and
              in compliance with this Privacy Policy.
            </p>
            <p className="legal-p">
              <strong>Bot and abuse prevention.</strong> We use Cloudflare
              Turnstile to distinguish people from automated traffic when you
              create an account or use the symptom checker without one. On the
              symptom checker it runs invisibly, with nothing shown on screen.
              Turnstile collects device and browser signals and interaction data
              from the page it runs on, and processes them under the{" "}
              <a
                href="https://www.cloudflare.com/turnstile-privacy-policy/"
                className="legal-link"
                target="_blank"
                rel="noopener noreferrer"
              >
                Cloudflare Turnstile Privacy Addendum
              </a>
              . It does not read the contents of the forms you submit, and it is
              not used for advertising or to track you across other sites.
            </p>
            <p className="legal-p">
              <strong>Maps.</strong> The Find a Vet page can display an
              interactive map supplied by Mapbox. When it loads, your browser
              requests the map directly from Mapbox, which receives your IP
              address and records the map load. Mapbox processes that under the{" "}
              <a
                href="https://www.mapbox.com/legal/privacy"
                className="legal-link"
                target="_blank"
                rel="noopener noreferrer"
              >
                Mapbox Privacy Policy
              </a>
              . The map is not told which clinic you are viewing, it is not used
              for advertising, and it is not used to track you across other
              sites.
            </p>
            <p className="legal-p">
              <strong>Payments.</strong> The Service is currently free and we do
              not process payments. If we introduce paid features, we will use a
              third-party payment processor, and we will update this Policy
              before doing so.
            </p>
            <h3 className="legal-h3">4.3 Artificial Intelligence Processing</h3>
            <p className="legal-p">
              Certain features of the Service are powered by third-party
              artificial intelligence providers. To deliver these features, we
              transmit the content you submit to those providers for processing.
              This includes symptom descriptions and conversation content you
              enter into the symptom checker, pet profile and health record
              information relevant to the request, and receipt images or
              veterinary documents you upload.
            </p>
            <p className="legal-p">
              We use these providers to generate triage guidance, prepare visit
              summaries, extract information from documents you upload, and
              produce cost estimates and reminders. Our AI providers process
              this content solely to return a result to us. We do not authorize
              them to use your content to train their models. Our
              providers&apos; published API terms state that content submitted
              through their API is not used to train their models, and we do not
              opt in to any programme that would change that. We do not send
              your name, email address, or account credentials with these
              requests.
            </p>
            <p className="legal-p">
              AI-generated output is informational only and is not veterinary
              advice, diagnosis, or treatment. See our{" "}
              <a href="/terms-of-service" className="legal-link">
                Terms of Service
              </a>{" "}
              for the limitations that apply to these features.
            </p>
            <h3 className="legal-h3">4.4 Community-Submitted Pricing Data</h3>
            <p className="legal-p">
              Price submissions you voluntarily contribute to the Nehalyn
              pricing database are displayed publicly to other users as
              aggregated, anonymized pricing information associated with a
              veterinary clinic. We do not display your name or personal account
              information in connection with submitted prices. Receipt images
              and supporting documents you upload are used solely for internal
              verification purposes and are not published.
            </p>
            <h3 className="legal-h3">
              4.5 Affiliate Partnerships and Future Practices
            </h3>
            <p className="legal-p">
              Nehalyn may in the future introduce affiliate referral programs or
              other commercial partnerships. If such arrangements involve the
              use of tracking technologies that could constitute "sharing" of
              personal information under applicable law, we will update this
              Privacy Policy, provide notice to users before such practices take
              effect, and offer California residents a clear mechanism to opt
              out. We will not change our data sharing practices with respect to
              already-collected information without providing prior notice.
            </p>
            <h3 className="legal-h3">4.6 Aggregated and De-Identified Data</h3>
            <p className="legal-p">
              We may use and disclose aggregated, de-identified data — data that
              cannot reasonably be used to identify you or your pet — for
              business analysis, service improvement, research, and industry
              reporting. Such data does not constitute personal information
              under applicable law.
            </p>
            <h3 className="legal-h3">4.7 Legal Disclosures</h3>
            <p className="legal-p">
              We may disclose your personal information when required by
              applicable law, regulation, legal process, or governmental
              request, or when we reasonably believe disclosure is necessary to
              protect the rights, property, or safety of Nehalyn, our users, or
              the public.
            </p>
            <h3 className="legal-h3">4.8 Business Transfers</h3>
            <p className="legal-p">
              If Nehalyn is involved in a merger, acquisition, or sale of all or
              a portion of its assets, your personal information may be
              transferred as part of that transaction. We will provide notice
              before your personal information is transferred and becomes
              subject to a different privacy policy.
            </p>
          </div>

          <div className="legal-divider" />

          {/* 5 */}
          <div className="legal-section">
            <h2 className="legal-h2">5. Your Rights and Choices</h2>
            <h3 className="legal-h3">5.1 Access and Correction</h3>
            <p className="legal-p">
              You may access and update your account information and pet
              profiles at any time through the Service. You are responsible for
              maintaining the accuracy of the information you provide.
            </p>
            <h3 className="legal-h3">5.2 Data Portability</h3>
            <p className="legal-p">
              You may request an export of your pet's health profile at any time
              by contacting us at{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="legal-link">
                {CONTACT_EMAIL}
              </a>
              . Your pet's health records belong to you. Nehalyn does not lock
              you into our platform.
            </p>
            <h3 className="legal-h3">5.3 Deletion</h3>
            <p className="legal-p">
              You may request deletion of your account and associated personal
              information through your account settings or by contacting us at{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="legal-link">
                {CONTACT_EMAIL}
              </a>
              . We will process deletion requests within thirty (30) days,
              subject to legal retention obligations, fraud prevention
              requirements, and dispute resolution needs.
            </p>
            <h3 className="legal-h3">5.4 Communications Preferences</h3>
            <p className="legal-p">
              You may opt out of marketing communications at any time by using
              the unsubscribe link in any marketing email or by contacting us at{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="legal-link">
                {CONTACT_EMAIL}
              </a>
              . Transactional communications relating to your account may
              continue after you unsubscribe from marketing.
            </p>
          </div>

          <div className="legal-divider" />

          {/* 6 */}
          <div className="legal-section">
            <h2 className="legal-h2">6. Data Retention</h2>
            <p className="legal-p">
              We retain your personal information for as long as your account is
              active or as necessary to provide the Service. We also retain
              information as necessary to comply with legal obligations, resolve
              disputes, enforce our agreements, and prevent fraud and abuse.
              When information is no longer required for these purposes, we
              delete or de-identify it.
            </p>
            <p className="legal-p">
              <strong>Guest usage records.</strong> The hashed IP records
              described in Section 2.2 are deleted within seven (7) days. They
              are never linked to an account, and they are not used for any
              purpose other than applying the free-check allowance.
            </p>
            <p className="legal-p">
              <strong>Price lookup records.</strong> The records of price lookups
              made while signed in, described in Section 2.2, are
              deleted within ninety (90) days, and immediately if you delete
              your account. They are used only to apply fair-use limits and to
              prevent automated copying of pricing data.
            </p>
            <p className="legal-p">
              <strong>Uploaded documents.</strong> Receipt images and veterinary
              documents you upload are retained only as long as needed to verify
              the information they contain. Once a submission has been reviewed
              and either accepted or declined, we delete the underlying document
              within ninety (90) days. Pricing information extracted from a
              document and added to our database is retained after the document
              is deleted, in the aggregated and anonymized form described in
              Section 4.4.
            </p>
            <p className="legal-p">
              <strong>Account deletion.</strong> If you delete your account, we
              remove your profile, pet records, symptom checker history, and any
              uploaded documents, subject to the legal and fraud-prevention
              exceptions described above. Pricing data you contributed to the
              community database remains, as it is stored in a form that does
              not identify you.
            </p>
          </div>

          <div className="legal-divider" />

          {/* 7 */}
          <div className="legal-section">
            <h2 className="legal-h2">7. Data Security</h2>
            <p className="legal-p">
              We implement administrative, technical, and physical safeguards
              designed to protect your personal information against unauthorized
              access, disclosure, alteration, and destruction. These measures
              include encryption of data in transit and access controls limiting
              internal access to personal information.
            </p>
            <p className="legal-caps">
              NOTWITHSTANDING THE FOREGOING, NO METHOD OF TRANSMISSION OVER THE
              INTERNET OR METHOD OF ELECTRONIC STORAGE IS COMPLETELY SECURE. WE
              CANNOT GUARANTEE THE ABSOLUTE SECURITY OF YOUR INFORMATION. YOU
              PROVIDE INFORMATION TO US AT YOUR OWN RISK.
            </p>
          </div>

          <div className="legal-divider" />

          {/* 8 */}
          <div className="legal-section">
            <h2 className="legal-h2">8. Children's Privacy</h2>
            <p className="legal-p">
              The Service is not directed to children under the age of 13. We do
              not knowingly collect personal information from children under 13.
              If you believe that a child under 13 has provided personal
              information to us, please contact us at{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="legal-link">
                {CONTACT_EMAIL}
              </a>{" "}
              and we will take reasonable steps to delete such information.
            </p>
          </div>

          <div className="legal-divider" />

          {/* 9 */}
          <div id="california" className="legal-section">
            <h2 className="legal-h2">9. California Residents — CCPA</h2>
            <p className="legal-p">
              If you are a California resident, you have the following rights
              under the California Consumer Privacy Act of 2018, as amended by
              the California Privacy Rights Act of 2020, subject to applicable
              exceptions:
            </p>
            <ul className="legal-ul">
              <li>
                <strong>Right to Know:</strong> You have the right to request
                disclosure of the categories and specific pieces of personal
                information we have collected about you, the categories of
                sources, the business purposes for collection, and the
                categories of third parties with whom we share information;
              </li>
              <li>
                <strong>Right to Delete:</strong> You have the right to request
                deletion of personal information we have collected about you,
                subject to certain exceptions;
              </li>
              <li>
                <strong>Right to Correct:</strong> You have the right to request
                correction of inaccurate personal information we maintain about
                you;
              </li>
              <li>
                <strong>Right to Opt Out of Sale or Sharing:</strong> Nehalyn
                does not sell your personal information and does not share it
                for cross-context behavioral advertising;
              </li>
              <li>
                <strong>Right to Non-Discrimination:</strong> We will not
                discriminate against you for exercising any of your CCPA rights.
              </li>
            </ul>
            <p className="legal-p">
              To exercise your rights, contact us at{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="legal-link">
                {CONTACT_EMAIL}
              </a>{" "}
              with the subject line "CCPA REQUEST." We will verify your identity
              before responding. We will respond within 45 days of receipt, with
              a possible 45-day extension where reasonably necessary.
            </p>
            <p className="legal-p">
              <strong>Do Not Track:</strong> The Service does not alter its
              behavior in response to Do Not Track signals from your browser.
            </p>
          </div>

          <div className="legal-divider" />

          {/* 10 */}
          <div className="legal-section">
            <h2 className="legal-h2">10. Changes to This Policy</h2>
            <p className="legal-p">
              We may update this Privacy Policy from time to time. When we make
              material changes, we will notify you by updating the effective
              date and, where appropriate, by providing additional notice
              through the Service or by email. Your continued use of the Service
              after the effective date of any modification constitutes your
              acceptance of the changes.
            </p>
          </div>

          <div className="legal-divider" />

          {/* 11 */}
          <div className="legal-section">
            <h2 className="legal-h2">11. Contact</h2>
            <p className="legal-p">
              If you have questions, concerns, or requests regarding this
              Privacy Policy or our privacy practices, please contact us:
            </p>
            <p className="legal-p">
              <strong>Nehalyn, LLC</strong>
              <br />
              Email:{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="legal-link">
                {CONTACT_EMAIL}
              </a>
              <br />
              Mailing Address: {COMPANY_ADDRESS}
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
