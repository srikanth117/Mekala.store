import { useState } from "react";
import { createAdminAccessRequest, getAuthErrorMessage, signUp } from "../services/authService.js";
import { validation } from "../utils/validation.js";

export default function AdminRegister() {
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const passwordError = validation.password(data.password);
    if (passwordError) {
      setMessage(passwordError);
      return;
    }
    if (data.password !== data.confirmPassword) {
      setMessage("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    setMessage("");
    try {
      const credential = await signUp(data);
      await createAdminAccessRequest(credential.user);
      setSubmitted(true);
    } catch (error) {
      setMessage(error?.code === 401 || error?.code === 403
        ? "Could not save your request. Confirm the Appwrite admin_access_requests collection allows authenticated user creation."
        : getAuthErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="content-page narrow-page">
      <p className="eyebrow">MEKALA.STORE</p>
      <h1>Request admin access</h1>
      {submitted ? (
        <div className="form-card">
          <p role="status">Your request was submitted for review. This account does not have admin access yet.</p>
          <a className="button button-primary" href="/">Return to store</a>
        </div>
      ) : (
        <form className="form-card" onSubmit={submit}>
          <label>Full name<input autoComplete="name" maxLength={80} name="name" required /></label>
          <label>Email address<input autoComplete="email" name="email" required type="email" /></label>
          <label>Password<input autoComplete="new-password" minLength={8} name="password" required type="password" /></label>
          <label>Confirm password<input autoComplete="new-password" name="confirmPassword" required type="password" /></label>
          {message && <p className="form-error" role="alert">{message}</p>}
          <button className="button button-primary" disabled={isSubmitting} type="submit">
            {isSubmitting ? "Submitting request..." : "Create account and request access"}
          </button>
          <p>Access is not granted until the request is approved.</p>
        </form>
      )}
      <p className="login-register"><a href="/">Back to store</a></p>
    </main>
  );
}