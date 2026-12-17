import pluralize from 'pluralize';
import Component from '../Component';
import { OriginalError } from '../Service/errors';
import { Schema, type Infer, type PropertiesSchemaSource } from '@kravc/schema';
import type { SecurityRequirements, ErrorResponse } from '../Service/authorize';
import { get, isEmpty, cloneDeep, startCase, capitalize } from 'lodash';
import Context, { withSafeAttributes, type QueryMap, type MutationMap } from '../Context';

export type Result = Record<string, unknown>;

type ComponentActionMethod = (
  context: Context,
  query: QueryMap,
  mutation: MutationMap
) => Promise<Result>;

/** Flattens an intersection so that it reads as a single object type. */
type Prettify<T> = { [K in keyof T]: T[K] };

/**
 * Resolves a query schema source to the parameters it describes.
 *
 * A source that is the schema source type itself, rather than a particular one,
 * describes nothing, so an operation that declares no query of its own adds no
 * parameters.
 */
type QueryParameters<Query> = [PropertiesSchemaSource] extends [Query]
  ? object
  : Query extends PropertiesSchemaSource
    ? Infer<Schema<Query>>
    : object;

/** Resolves a mutation schema to the parameter it is nested under. */
type MutationParameter<Mutation> = Mutation extends Schema
  ? { mutation: Infer<Mutation> }
  : Mutation extends PropertiesSchemaSource
    ? { mutation: Infer<Schema<Mutation>> }
    : object;

/**
 * Parameters an operation receives, read from its own `query` and `mutation`,
 * so that an operation overriding either is described by what it declares.
 */
export type Input<T extends { query: unknown; mutation: unknown }> = Prettify<
  & EffectiveQuery<T>
  & EffectiveMutation<T>
>;

/**
 * A component an operation is built for.
 *
 * Describes what an operation function reads off a component rather than the
 * component class itself, whose constructor is generic over its attributes and
 * so accepts no particular component.
 */
export type OperationComponent = {
  isComponent: boolean;
  getTitle(isCapitalized?: boolean, isPlural?: boolean): string;
  schema?: unknown;
  mutationSchema?: unknown;
};

/**
 * A class an operation function returns: the operation, carrying what that
 * function contributes to the query and mutation.
 *
 * The contribution is held apart from `query` and `mutation` themselves, so
 * that an operation stays free to declare either as it needs, which narrowing
 * the statics directly would prevent.
 *
 * It exists in types only, under a plain name rather than a symbol, so that
 * declarations generated for operations outside of this package can name it.
 */
export type OperationClass<Contributed = object> = typeof Operation & {
  readonly __contributed?: Contributed;
};

/** Returns what an operation function contributed to a class. */
type Contribution<T> = T extends { __contributed?: infer C } ? C : object;

/** Returns the query an operation is described by, its own or the contributed one. */
type EffectiveQuery<T extends { query: unknown }> =
  & QueryParameters<T['query']>
  & QueryParameters<Contribution<T> extends { query: infer Q } ? Q : null>;

/** Returns the mutation an operation is described by, its own or the contributed one. */
type EffectiveMutation<T extends { mutation: unknown }> =
  [null | Schema | PropertiesSchemaSource] extends [T['mutation']]
    ? MutationParameter<Contribution<T> extends { mutation: infer M } ? M : null>
    : MutationParameter<T['mutation']>;

export type OperationResponse = {
  result: Record<string, unknown>;
  headers: Record<string, unknown>;
  multiValueHeaders: Record<string, unknown>;
}

/** Operation */
class Operation {
  private _context: Context;
  private _headers: Record<string, unknown>;
  private _multiValueHeaders: Record<string, unknown>;

  /** Creates an instance of operation. */
  constructor(context: Context) {
    const className = get(this.constructor, 'id')!;

    this._context = context;
    this._headers = {};
    this._multiValueHeaders = {};

    return withSafeAttributes(this, className);
  }

  /** Returns supported operation types. */
  static get types() {
    return {
      READ: 'read',
      CREATE: 'create',
      UPDATE: 'update',
      DELETE: 'delete'
    };
  }

  /** Flags if a component class. */
  static get isComponent(): boolean {
    return false;
  }

  /** Returns default operation type. */
  static get type() {
    return Operation.types.READ;
  }

  /** Flags if operation is of a create type. */
  static get isCreate() {
    return this.type === Operation.types.CREATE;
  }

  /** Flags if operation is of an update type. */
  static get isUpdate() {
    return this.type === Operation.types.UPDATE;
  }

  /** Returns component class the operations is defined for. */
  static get Component(): null | typeof Component {
    return null;
  }

  /** Returns related component name. */
  static get componentName() {
    return this.Component?.name;
  }

  /** Returns component action name for the operation to execute. */
  static get componentAction() {
    return this.type;
  }

  /** Returns component schema. */
  static get componentSchema() {
    return this.Component?.schema;
  }

  /** Returns component mutation schema. */
  static get componentMutationSchema() {
    return this.Component?.mutationSchema;
  }

  /** Returns operation ID. */
  static get id(): string {
    const hasOperationName =
      this.name !== 'Operation' &&
      this.name !== '';

    if (hasOperationName) {
      return this.name;
    }

    if (!this.Component) {
      throw new Error('Operation ID is undefined');
    }

    const isIndex = [
      'index',
      'indexAll'
    ].includes(this.componentAction);

    const componentAction = this.componentAction.replace('indexAll', 'list');
    const actionName = startCase(componentAction);

    if (isIndex) {
      const componentTitlePlural = pluralize(startCase(this.componentName));
      return `${actionName}${componentTitlePlural}`;
    }

    return `${actionName}${this.componentName}`;
  }

  /** Returns operation tags. */
  static get tags(): string[] {
    if (!this.componentName) {
      return [];
    }

    const tag = this.componentName;

    return [ tag ];
  }

  /** Returns operation summary. */
  static get summary(): string {
    if (!this.Component) {
      return '';
    }

    const componentName = this.Component.getTitle(false);

    return capitalize(`${this.componentAction} ${componentName}`);
  }

  /** Returns a list of permissions to access operation. */
  static get permissions(): null | string[] {
    return null;
  }

  /** Returns operation description. */
  static get description() {
    return '';
  }

  /** Returns operation security requirements. */
  static get security(): SecurityRequirements {
    return [];
  }

  /** Returns possible operation errors. */
  static get errors() {
    let errors = {} as Record<string, ErrorResponse>;

    for (const orRequirement of this.security) {
      const andRequirements = Object.values(orRequirement);

      for (const andRequirement of andRequirements) {
        errors = {
          ...andRequirement.errors,
          ...errors
        };
      }
    }

    if (this.inputSchema) {
      errors.InvalidInputError = {
        statusCode: 400,
        description: 'Invalid operation input, make sure operation parameters' +
          ' do match specification'
      };

      errors.InvalidParametersError = {
        statusCode: 400,
        description: 'Invalid operation parameters, input syntax is correct,' +
          ' but input values are not processable'
      };
    }

    errors.UnprocessableConditionError = {
      statusCode: 422,
      description: 'Operation failed to process the request cause of expected' +
        ' exit condition'
    };

    if (this.outputSchema) {
      errors.InvalidOutputError = {
        statusCode: 500,
        description: 'Invalid output returned by the operation, this issue' +
          ' to be addressed by service developer'
      };
    }

    return errors;
  }

  /** Returns status code for an error. */
  static getErrorStatusCode(error: OriginalError): number {
    const { code } = error;
    return get(this.errors, `${code}.statusCode`, 500) as number;
  }

  /** Flags if an error code is declared by the operation. */
  static hasError(code?: string): boolean {
    if (!code) {
      return false;
    }

    const hasErrorDeclared = code in this.errors;

    return hasErrorDeclared;
  }

  /** Returns operation query schema source. */
  static get query(): null | PropertiesSchemaSource {
    return null;
  }

  /** Returns operation mutation schema instance or schema source. */
  static get mutation(): null | Schema | PropertiesSchemaSource {
    if (this.componentMutationSchema) {
      if (this.isUpdate) {
        return this.componentMutationSchema.pure();
      }

      if (this.isCreate) {
        return this.componentMutationSchema.clone();
      }
    }

    return null;
  }

  /** Returns operation mutation schema. */
  static get mutationSchema(): null | Schema {
    if (!this.mutation) {
      return null;
    }

    return new Schema(this.mutation, `${this.id}InputMutation`);
  }

  /** Returns operation input validation schema. */
  static get inputSchema(): null | Schema {
    const source = {
      ...this.query,
    } as Record<string, unknown>;

    if (this.mutationSchema) {
      source.mutation = {
        $ref: `${this.id}InputMutation`,
        required: true
      };
    }

    if (isEmpty(source)) {
      return null;
    }

    return new Schema(source as PropertiesSchemaSource, `${this.id}Input`);
  }

  /** Returns operation output schema instance or schema source. */
  static get output(): null | Schema | PropertiesSchemaSource {
    if (!this.componentSchema) {
      return null;
    }

    return {
      data: {
        $ref: this.componentSchema.id,
        required: true
      }
    };
  }

  /** Returns operation output validation schema. */
  static get outputSchema(): null | Schema {
    if (!this.output) {
      return null;
    }

    return new Schema(this.output, `${this.id}Output`);
  }

  /** Flags if operation has output. */
  static get hasOutput(): boolean {
    return !!this.outputSchema;
  }

  /** Returns component action method binded to component. */
  static get componentActionMethod() {
    const { Component, componentAction } = this;

    if (Component) {
      const componentActionMethod = get(Component, componentAction) as ComponentActionMethod;

      if (!componentActionMethod) {
        throw new Error(`Operation "${this.id}" expects component action` +
          ` method "${Component.name}.${componentAction}(context, ...)" to be` +
          ' defined');
      }

      return componentActionMethod.bind(Component);
    }

    throw new Error(`Operation "${this.id}" expects component to be defined`);
  }

  /** Adds header value to context headers. */
  setHeader(name: string, value: unknown, isMultiValue = false) {
    if (isMultiValue) {
      this._multiValueHeaders[name.toLowerCase()] = value;

      return;
    }

    this._headers[name.toLowerCase()] = value;
  }

  /** Returns operation context. */
  get context() {
    return this._context;
  }

  /** Pre-processes operation parameters before action. */
  async before(
    parameters: Record<string, unknown>
  ): Promise<Record<string, unknown> | void> {
    return parameters;
  }

  /** Executes component action. */
  async action(parameters: Record<string, unknown>): Promise<{ data?: Result }> {
    const { Component } = this.constructor as typeof Operation;

    if (!Component) {
      return {};
    }

    const { mutation = {}, ...query } = parameters;
    const { componentActionMethod } = this.constructor as typeof Operation;

    const data = await componentActionMethod(this.context, query, mutation as MutationMap);

    return { data };
  }

  /** Post-processes operation result after action. */
  async after(_parameters: Record<string, unknown>, result?: unknown): Promise<unknown | void> {
    return result;
  }

  /** Creates activity for mutation operation. */
  async createActivity(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _input: Record<string, unknown>,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _data?: Result
  ): Promise<void> {
    return;
  }

  /** Executes operation for the request input. */
  async exec(input: Record<string, unknown>): Promise<OperationResponse> {
    let parameters = cloneDeep(input);
    let result: Result;

    const beforeResult = await this.before(parameters);

    parameters = beforeResult
      ? beforeResult
      : parameters;

    result = await this.action(parameters);

    const afterResult = await this.after(parameters, result.data || result);

    result = afterResult
      ? (
          result.data
            ? { ...result, data: afterResult }
            : afterResult as Result
        )
      : result;

    const { data } = result;
    await this.createActivity(input, data as Result | undefined);

    return {
      result,
      headers: this._headers,
      multiValueHeaders: this._multiValueHeaders
    };
  }
}

export default Operation;
