import { useState } from "react";
import { getAuthErrorMessage, signUp } from "../services/authService.js";
import { validation } from "../utils/validation.js";

export default function Register() {
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const error = validation.password(data.password);
    if (error) {
      setMessage(error);
      setSuccess(false);
      return;
    }
    if (data.password !== data.confirmPassword) {
      setMessage("Passwords do not match.");
      setSuccess(false);
      return;
    }

    setIsSubmitting(true);
    setMessage("");
    setSuccess(false);
    try {
      await signUp(data);
      setMessage("Your account is ready. You are signed in.");
      setSuccess(true);
    } catch (cause) {
      setMessage(getAuthErrorMessage(cause));
    } finally {
      setIsSubmitting(false);
    }
  }
  return (
    <section className="content-page narrow-page"><p className="eyebrow">JOIN MEKALA.STORE</p><h1>Create an account</h1>
      <form className="form-card" onSubmit={submit}>
        <label>Full name<input name="name" autoComplete="name" required /></label>
        <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" autoComplete="new-password" minLength="8" required /></label>
        <label>Confirm password<input name="confirmPassword" type="password" autoComplete="new-password" required /></label>
        {message && <p className={success ? "success-message" : "form-error"} role={success ? "status" : "alert"}>{message}</p>}
        {success ? (
          <a className="button button-primary" href="/">Continue to the store</a>
        ) : (
          <button className="button button-primary" disabled={isSubmitting} type="submit">
            {isSubmitting ? "Creating account..." : "Create account"}
          </button>
        )}
      </form>
      <p className="login-register">Already have an account? <a href="/login">Sign in</a></p>
    </section>
  );
}
