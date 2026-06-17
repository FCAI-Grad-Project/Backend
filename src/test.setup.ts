process.env.ENV_TYPE = "testing";

// Dynamic import: the `ENV_TYPE` assignment above must run before `./lib/s3`
// (and its transitive `../config/env`) is evaluated, since env.ts reads
// process.env at module load to pick the test vs dev DB. A static `import`
// would be hoisted and evaluated before this assignment.
const { init_object_storage } = await import("./lib/s3");

await init_object_storage();
