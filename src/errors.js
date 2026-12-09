/** Error that is safe to show to the person. */
class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
module.exports = { UserError };
