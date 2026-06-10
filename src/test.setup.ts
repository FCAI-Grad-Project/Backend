process.env.ENV_TYPE = "testing";

import { init_object_storage } from "./lib/s3";

await init_object_storage();
