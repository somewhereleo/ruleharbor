import ruleharbor = require('ruleharbor');
const result = ruleharbor.validate(ruleharbor.object({ email: ruleharbor.email() }), { email: 'user@example.com' });
if (result.ok) {
  const email: string = result.data.email;
  void email;
}
