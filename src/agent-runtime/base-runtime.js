export class BaseRuntime {
  async run() {
    throw new Error("runtime 必须实现 run()");
  }
}
