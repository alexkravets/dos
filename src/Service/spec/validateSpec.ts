import ZSchema from 'z-schema';
import jsonSchema from '../../../assets/schemas/oas2.json';
import { OpenAPIV2 } from 'openapi-types';

/** Validates service specification JSON schema. */
const validateSpec = (specJson: string): OpenAPIV2.Document => {
  const spec = JSON.parse(specJson);

  const validator = ZSchema.create({ ignoreUnknownFormats: true, safe: true });
  const { valid: isValid, err } = validator.validate(spec, { ...jsonSchema, id: 'Spec' });

  if (isValid) {
    return spec;
  }

  const errorsJson = JSON.stringify(err!.details, null, 2);

  throw new Error(`Service spec validation failed: ${errorsJson}\nService spec: ${specJson}`);
};

export default validateSpec;
