const { FunctionError } = require("./appwriteClient");

async function createPaymentHandler() {
  throw new FunctionError("unimplemented", "Configure a payment provider before processing payments.");
}

module.exports = {
  createPaymentHandler,
};
