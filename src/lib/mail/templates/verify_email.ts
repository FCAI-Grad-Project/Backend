export function verify_token_template(token: string) {
  return `
  <h1>Verify Email Token</h1>
  <p>
  this is the email verification token please copy it<br/>
  </p>
  <p>
  ${token}
  </p>
  `;
}
