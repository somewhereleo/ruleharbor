import { discriminatedObject, email, number, string, object, nullable, optional, patchObject, refine, validate, validateFields, type Infer } from 'ruleharbor';

const schema = object({
  email: email(),
  count: refine(optional(number({ coerce: true })), value => value > 0),
});
type Output = Infer<typeof schema>;

const minimal: Output = { email: 'user@example.com' };
const result = validate(schema, minimal);
if (result.ok) {
  const count: number | undefined = result.data.count;
  void count;
} else {
  const first: string | number | undefined = result.issues[0]?.path[0];
  void first;
}

// @ts-expect-error The required email field cannot be omitted.
const missing: Output = { count: 1 };
// @ts-expect-error The validated count is numeric.
const invalid: Output = { email: 'user@example.com', count: '1' };
void [missing, invalid];

validateFields(schema, new URLSearchParams("email=user%40example.com"), { maxIssues: 1 });

const delivery = discriminatedObject('method', { email: { address: email() }, sms: { phone: string() } });
const decoded = validate(delivery, { method: 'sms', phone: '+12025550123' });
if (decoded.ok && decoded.data.method === 'sms') {
  const phone: string = decoded.data.phone;
  void phone;
  // @ts-expect-error Only the email branch has an address.
  void decoded.data.address;
}

const profilePatch = patchObject({ name: string(), note: nullable(string()) });
const validUpdate: Infer<typeof profilePatch> = { note: null };
const unchanged: Infer<typeof profilePatch> = {};
// @ts-expect-error The name field does not accept null.
const invalidUpdate: Infer<typeof profilePatch> = { name: null };
void [validUpdate, unchanged, invalidUpdate];
