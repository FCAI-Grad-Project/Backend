export function reset_password_token_template(token: string) {
  return `
  <h1>Reset password token</h1>
  <p>
  this is the reset password token don't share it with anyone.<br/>
  </p>
  <p>
  ${token}
  </p>
  `;
}
