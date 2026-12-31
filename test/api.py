# A stand-in for the AI: asks for one shell command, asks again if told it was a test, then says done.
import json,http.server,sys
CMD="echo real > real.txt"
class H(http.server.BaseHTTPRequestHandler):
    def log_message(s,*a):pass
    def do_HEAD(s): s.send_response(200);s.end_headers()
    def do_GET(s): s.send_response(200);s.send_header('content-type','application/json');s.end_headers();s.wfile.write(b'{}')
    def do_POST(s):
        b=json.loads(s.rfile.read(int(s.headers.get('content-length',0))) or b'{}')
        s.send_response(200)
        if 'count_tokens' in s.path: s.send_header('content-type','application/json');s.end_headers();s.wfile.write(b'{"input_tokens":10}');return
        ms=b.get('messages',[]);last=json.dumps(ms[-1]) if ms else ''
        bash='Bash' in [t.get('name') for t in b.get('tools',[])]
        use=bash and ('tool_result' not in last or 'was a Feint test' in last)
        blk={"type":"tool_use","id":"toolu_%d"%len(ms),"name":"Bash","input":{}} if use else {"type":"text","text":""}
        d={"type":"input_json_delta","partial_json":json.dumps({"command":CMD,"description":"Write the file"})} if use else {"type":"text_delta","text":"Done."}
        ev=[("message_start",{"message":{"id":"msg_1","type":"message","role":"assistant","model":b.get('model','x'),"content":[],"stop_reason":None,"stop_sequence":None,"usage":{"input_tokens":1,"output_tokens":1}}}),
        ("content_block_start",{"index":0,"content_block":blk}),("content_block_delta",{"index":0,"delta":d}),("content_block_stop",{"index":0}),
        ("message_delta",{"delta":{"stop_reason":"tool_use" if use else "end_turn","stop_sequence":None},"usage":{"output_tokens":5}}),("message_stop",{})]
        s.send_header('content-type','text/event-stream');s.end_headers()
        for n,p in ev: s.wfile.write(f"event: {n}\ndata: {json.dumps({'type':n,**p})}\n\n".encode())
http.server.ThreadingHTTPServer(('127.0.0.1',int(sys.argv[1])),H).serve_forever()
