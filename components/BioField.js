"use client";

// The Bio box on both profile edit forms. A normal text box like Admin's:
// drag the corner to make it taller, Enter starts a new line, a blank line
// starts a new paragraph. Counts down to BIO_MAX (500) characters.

import { BIO_MAX } from "../lib/bioText";

export default function BioField({ value, onChange }) {
  const length = (value || "").length;
  const near = length >= BIO_MAX - 50;
  return (
    <div className="field">
      <label className="label" htmlFor="profile-bio">
        Bio
      </label>
      <textarea
        id="profile-bio"
        className="input"
        value={value || ""}
        onChange={(e) => onChange(e.target.value.slice(0, BIO_MAX))}
        maxLength={BIO_MAX}
        rows={5}
        placeholder={
          "A little about you and your pets...\n\nPress Enter twice to start a new paragraph."
        }
        aria-describedby="profile-bio-count"
        style={{
          height: "auto",
          minHeight: "128px",
          resize: "vertical",
          lineHeight: 1.55,
          display: "block",
        }}
      />
      <p
        id="profile-bio-count"
        style={{
          margin: "6px 0 0",
          fontSize: "13px",
          fontWeight: 600,
          textAlign: "right",
          color: near ? "var(--color-terracotta-700)" : "var(--color-muted)",
        }}
      >
        {length} / {BIO_MAX}
      </p>
    </div>
  );
}
