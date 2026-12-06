const { FunctionError } = require("./appwriteClient");

async function sendNotificationHandler(context) {
  if (!context.auth?.uid) {
    throw new FunctionError("unauthenticated", "Sign in before requesting a notification.");
  }
  throw new FunctionError("unimplemented", "Configure a notification provider before sending messages.");
}

module.exports = {
  sendNotificationHandler,
};
