import { useEffect, useState } from "react";
import AccountPage from "../layouts/AccountPage.jsx";
import { useAuth } from "../hooks/useAuth.js";
import { updateCurrentUserName } from "../services/authService.js";

export default function MyProfile() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.displayName || "");
  const [status, setStatus] = useState({ message: "", error: false });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(user?.displayName || "");
  }, [user?.uid, user?.displayName]);

  async function saveProfile(event) {
    event.preventDefault();
    setStatus({ message: "", error: false });
    setSaving(true);
    try {
      const updatedUser = await updateCurrentUserName(name);
      setUser({ ...user, displayName: updatedUser.displayName });
      setName(updatedUser.displayName);
      setStatus({ message: "Your profile name has been saved.", error: false });
    } catch (error) {
      setStatus({ message: error.message || "Could not save your profile.", error: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AccountPage title="My profile" description="Keep your account details up to date.">
      <form className="account-card account-form" onSubmit={saveProfile}>
        <div>
          <h2>Personal details</h2>
          <p>Update the name shown on your account.</p>
        </div>
        <label>
          Full name
          <input autoComplete="name" maxLength="80" onChange={(event) => setName(event.target.value)} required value={name} />
        </label>
        <div className="account-form-grid">
          <div className="account-field-readonly">
            <span>Email address</span>
            <strong>{user?.email || "No email linked"}</strong>
          </div>
          <div className="account-field-readonly">
            <span>Phone number</span>
            <strong>{user?.phoneNumber || "No phone linked"}</strong>
          </div>
        </div>
        <p className="muted-copy small-copy">Email and phone changes need secure verification and are not available here yet.</p>
        {status.message && <p className={`account-inline-status${status.error ? " is-error" : " is-success"}`} role={status.error ? "alert" : "status"}>{status.message}</p>}
        <button className="button button-primary" disabled={saving} type="submit">{saving ? "Saving..." : "Save profile"}</button>
      </form>
    </AccountPage>
  );
}
