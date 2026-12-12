/** Step 3 of the KYC form: the declaration the customer must accept. */

export function KycAgreement() {
  return (
    <div className="flex flex-col gap-space-7 text-sm leading-relaxed text-ink-tertiary">
      <div className="flex flex-col gap-space-3">
        <h3 className="text-base font-semibold text-ink-secondary">
          Customer Declaration and Consent for Know Your Customer (KYC)
        </h3>
        <p>
          This declaration is part of the application for a banking relationship with Avarice
          Bank. Read every clause before you tick the box at the end. When you submit this form,
          these clauses become binding between you and the Bank.
        </p>
      </div>

      <div className="flex flex-col gap-space-3">
        <h4 className="font-semibold text-ink-secondary">1. Correct information</h4>
        <p>
          I declare that every detail I entered in step 1 of this form is true, complete and
          correct to the best of my knowledge. This includes my name, date of birth, father&apos;s
          name, contact details, address, occupation, annual income, source of funds, permanent
          account number (PAN) and Aadhaar number. I will tell the Bank at once, in writing, if any
          of these details change.
        </p>
        <p>
          I understand that a false statement, a hidden fact, or a document that is not genuine is
          a ground for the Bank to reject this application, close my accounts, report the matter to
          the authorities, and take any other action that the law allows.
        </p>
      </div>

      <div className="flex flex-col gap-space-3">
        <h4 className="font-semibold text-ink-secondary">2. Documents I upload</h4>
        <p>
          I confirm that every document I uploaded in step 2 belongs to me, is current, and is not
          altered, forged or edited in any way. I give the Bank my consent to keep a copy of these
          documents, to read the information in them, and to compare that information with the
          details in this form.
        </p>
        <p>
          I agree that the Bank may ask for the original document at a branch, may ask for a
          self-attested copy, and may ask for more documents when the law or the Bank&apos;s policy
          requires it. If a document cannot be read, is expired, or does not match my details, the
          Bank may reject it and ask me to upload a new one.
        </p>
      </div>

      <div className="flex flex-col gap-space-3">
        <h4 className="font-semibold text-ink-secondary">3. Use of Aadhaar and PAN</h4>
        <p>
          I give my consent to the Bank to use my Aadhaar number and my PAN for identity
          verification, for the prevention of money laundering, and for the checks that the Income
          Tax Department and other regulators require. I understand that the Bank stores these
          numbers in a protected record and shows them only to staff, managers and auditors who
          need them to review this application.
        </p>
      </div>

      <div className="flex flex-col gap-space-3">
        <h4 className="font-semibold text-ink-secondary">4. Checking and sharing my data</h4>
        <p>
          I authorise the Bank to confirm my details with credit information companies, payment
          networks, identity verification agencies, and other banks, when this is needed to open or
          to keep my accounts. I authorise the Bank to share my data with regulators, courts and
          law-enforcement agencies when the law requires it.
        </p>
        <p>
          The Bank keeps my personal data only for as long as the law and its record-keeping policy
          require. After that period, the Bank deletes or anonymises the data in a safe way.
        </p>
      </div>

      <div className="flex flex-col gap-space-3">
        <h4 className="font-semibold text-ink-secondary">5. Review by the Bank</h4>
        <p>
          I understand that this form does not open an account by itself. A member of staff or a
          manager of the Bank will read my details and my documents, and will verify or reject this
          application. The Bank does not have to give a reason for a rejection, but it will inform
          me of the decision in the application.
        </p>
        <p>
          If the application is rejected, I may correct my details, upload new documents, and
          submit the form again. A resubmission starts a new review.
        </p>
      </div>

      <div className="flex flex-col gap-space-3">
        <h4 className="font-semibold text-ink-secondary">6. No money laundering, no fraud</h4>
        <p>
          I declare that I am not a politically exposed person, unless I have told the Bank in
          writing. I declare that the money that will move through my accounts is not the result of
          a crime and is not meant for terrorism, tax evasion, or any other illegal purpose. I agree
          that the Bank may freeze or close my accounts, and may report the matter, if it has a
          reasonable doubt about the source of my funds.
        </p>
      </div>

      <div className="flex flex-col gap-space-3">
        <h4 className="font-semibold text-ink-secondary">7. Electronic record and signature</h4>
        <p>
          I agree that this form, my typed name below, the date and time of submission, and the
          record of the documents I uploaded form a valid electronic record under the Information
          Technology Act. I agree that this record can be used as evidence in a dispute, the same as
          a signed paper form.
        </p>
        <p>
          I have read all seven clauses. I understand them. I accept them freely, without pressure
          from any person.
        </p>
      </div>
    </div>
  );
}
