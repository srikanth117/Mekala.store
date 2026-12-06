import { useEffect, useState } from "react";
import AccountPage from "../layouts/AccountPage.jsx";
import { useAuth } from "../hooks/useAuth.js";
import { createSavedAddress, deleteSavedAddress, getAddressErrorMessage, getSavedAddresses } from "../services/accountService.js";

export default function MyAddresses() {
  const { user } = useAuth();
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState({ message: "", error: false });

  useEffect(() => {
    let active = true;
    if (!user?.uid) {
      setLoading(false);
      return () => { active = false; };
    }

    setLoading(true);
    getSavedAddresses(user.uid)
      .then((savedAddresses) => {
        if (active) setAddresses(savedAddresses);
      })
      .catch((error) => {
        if (active) setStatus({ message: getAddressErrorMessage(error, "load"), error: true });
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [user?.uid]);

  async function addAddress(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const address = Object.fromEntries(
      Array.from(formData.entries(), ([key, value]) => [key, String(value)]),
    );
    setSaving(true);
    setStatus({ message: "", error: false });
    try {
      const savedAddress = await createSavedAddress(user.uid, address);
      setAddresses((current) => [savedAddress, ...current]);
      form.reset();
      setStatus({ message: "Your address has been saved.", error: false });
    } catch (error) {
      setStatus({ message: getAddressErrorMessage(error, "save"), error: true });
    } finally {
      setSaving(false);
    }
  }

  async function removeAddress(addressId) {
    setStatus({ message: "", error: false });
    try {
      await deleteSavedAddress(user.uid, addressId);
      setAddresses((current) => current.filter((address) => address.id !== addressId));
      setStatus({ message: "The address has been removed.", error: false });
    } catch (error) {
      setStatus({ message: getAddressErrorMessage(error, "remove"), error: true });
    }
  }

  return (
    <AccountPage title="My addresses" description="Save delivery details for a quicker checkout.">
      <form className="account-card account-form" onSubmit={addAddress}>
        <div>
          <h2>Add an address</h2>
          <p>Your saved addresses are private to your account.</p>
        </div>
        <div className="account-form-grid">
          <label>Address label<input autoComplete="off" maxLength="40" name="label" placeholder="Home, work..." required /></label>
          <label>Recipient name<input autoComplete="name" maxLength="80" name="recipient" required /></label>
          <label>Phone number<input autoComplete="tel" maxLength="24" name="phone" required /></label>
          <label>PIN code<input autoComplete="postal-code" maxLength="12" name="postalCode" required /></label>
        </div>
        <label>Address line 1<input autoComplete="address-line1" maxLength="120" name="line1" required /></label>
        <label>Address line 2 <span className="muted-copy small-copy">(optional)</span><input autoComplete="address-line2" maxLength="120" name="line2" /></label>
        <div className="account-form-grid">
          <label>City<input autoComplete="address-level2" maxLength="80" name="city" required /></label>
          <label>State<input autoComplete="address-level1" maxLength="80" name="state" /></label>
        </div>
        {status.message && <p className={`account-inline-status${status.error ? " is-error" : " is-success"}`} role={status.error ? "alert" : "status"}>{status.message}</p>}
        <button className="button button-primary" disabled={saving} type="submit">{saving ? "Saving..." : "Save address"}</button>
      </form>

      <section aria-labelledby="saved-addresses-title" className="account-card">
        <h2 id="saved-addresses-title">Saved addresses</h2>
        {loading ? <p className="muted-copy">Loading your saved addresses…</p> : addresses.length === 0 ? (
          <div className="account-empty-state">
            <p>You haven’t saved an address yet. Add one above to keep it ready for checkout.</p>
          </div>
        ) : (
          <div className="account-address-list">
            {addresses.map((address) => (
              <article className="account-address-card" key={address.id}>
                <div>
                  <h3>{address.label} · {address.recipient}</h3>
                  <p>{[address.line1, address.line2, address.city, address.state, address.postalCode].filter(Boolean).join("\n")}</p>
                  <p>Phone: {address.phone}</p>
                </div>
                <button aria-label={`Remove ${address.label} address for ${address.recipient}`} onClick={() => removeAddress(address.id)} type="button">Remove</button>
              </article>
            ))}
          </div>
        )}
      </section>
    </AccountPage>
  );
}
