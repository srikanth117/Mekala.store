const { FunctionError } = require("./appwriteClient");

async function trackOrderHandler() {
  throw new FunctionError("unimplemented", "Connect order tracking before looking up deliveries.");
}

module.exports = {
  trackOrderHandler,
};
