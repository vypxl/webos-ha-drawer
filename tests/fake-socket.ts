export class FakeSocket extends EventTarget {
  static OPEN = 1;
  static latest: FakeSocket;
  readyState = 1;
  sent: Array<{
    type: string;
    id: number;
    url_path?: string;
    entity_ids?: string[];
    service_data?: object;
    service?: string;
  }> = [];
  constructor() {
    super();
    FakeSocket.latest = this;
  }
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
  receive(msg: object) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(msg) }));
  }
  authenticate() {
    this.receive({ type: 'auth_required' });
    this.receive({ type: 'auth_ok' });
  }
  result(type: string, result: unknown, success = true) {
    const id = this.sent.filter((item) => item.type === type).pop()?.id;
    if (!id) throw new Error('Missing command ' + type);
    this.receive({
      type: 'result',
      id,
      success,
      result,
      error: success ? undefined : { message: 'denied' },
    });
    return id;
  }
  close() {
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }
}
