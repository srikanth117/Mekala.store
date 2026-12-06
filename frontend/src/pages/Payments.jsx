import AccountPage from "../layouts/AccountPage.jsx";

export default function Payments() {
  return (
    <AccountPage title="Payments" description="Manage how you pay for your Mekala.Store orders.">
      <section className="account-card">
        <div className="account-payment-symbol" aria-hidden="true">⌁</div>
        <h2>Payment methods</h2>
        <p>Saved payment methods aren’t available yet. Payments will be handled by a secure payment provider when checkout is connected.</p>
        <p className="muted-copy small-copy">For your safety, don’t enter or send card numbers, CVV codes, or banking passwords in this account.</p>
        <span className="account-badge">PAYMENTS NOT CONFIGURED</span>
      </section>
    </AccountPage>
  );
}
