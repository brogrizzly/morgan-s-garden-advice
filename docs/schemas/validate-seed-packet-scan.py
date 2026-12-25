"""Standalone draft shape checks. Requires Python jsonschema; no project runtime dependency."""
import json
from copy import deepcopy
from pathlib import Path
from jsonschema import Draft202012Validator, FormatChecker

base=Path(__file__).resolve().parent
schema=json.loads((base/"seed-packet-scan.v1.schema.json").read_text())
fixtures=json.loads((base/"seed-packet-scan.v1.fixtures.json").read_text())
packet=fixtures["needsReview"]
committed=fixtures["syntheticCommitted"]
T="2026-12-25T09:00:00-08:00"
def uid(i):return f"10000000-0000-4000-8000-{i:012d}"
def review(state="unreviewed",cands=None,selected=None,unknown=None,at=None):
 return {"state":state,"candidates":cands or [],"selectedCandidateId":selected,"unknownReason":unknown,"reviewedAt":at}
def prov(origin,cap=None,ocr=None,raw=None,link=None,title=None,retrieved=None,confidence=None):
 return {"origin":origin,"captureId":cap,"ocrAttemptId":ocr,"rawText":raw,"sourceUrl":link,"sourceTitle":title,"retrievedAt":retrieved,"confidence":confidence}
def cand(i,value,p):return {"id":uid(i),"value":value,"provenance":p}
v=Draft202012Validator(schema,format_checker=FormatChecker());Draft202012Validator.check_schema(schema)
for k,x in fixtures.items():
 if isinstance(x,dict):v.validate(x);print("accepted",k)
bad=[]
def reject(name,fn,original=packet):
 x=deepcopy(original);fn(x);assert not v.is_valid(x),name;bad.append(name)
reject("extra_key",lambda x:x.update(apiKey="not-allowed"))
reject("missing_confirmed_candidate",lambda x:x["fields"]["commonName"].update(selectedCandidateId=None))
reject("invalid_partial_date",lambda x:x["fields"].update(sellByDate=review("proposed",[cand(50,{"precision":"month","value":"2026-19"},prov("human_entry",raw="2026-19"))])))
reject("negative_depth",lambda x:x["fields"].update(sowDepthCm=review("proposed",[cand(51,{"min":-1,"max":1,"unit":"cm"},prov("human_entry",raw="-1 cm"))])))
reject("percent_over_100",lambda x:x["fields"].update(printedGerminationPercent=review("proposed",[cand(52,101,prov("human_entry",raw="101%"))])))
reject("invalid_barcode",lambda x:x["fields"].update(barcode=review("proposed",[cand(53,{"kind":"gtin","code":"123"},prov("human_entry",raw="123"))])))
reject("ocr_without_capture",lambda x:x["fields"]["vendor"]["candidates"][0]["provenance"].update(captureId=None))
reject("vendor_lookup_without_source",lambda x:x["fields"]["vendor"]["candidates"][0]["provenance"].update(origin="vendor_lookup"))
reject("commit_without_confirmation",lambda x:x.update(status="committed"))
reject("unconsented_network_lookup",lambda x:x["lookupAttempts"].append({"id":uid(55),"provider":"synthetic","mode":"consented_text_lookup","queriedAt":T,"identifiers":{"vendor":"DEMO","commonName":None,"scientificName":None,"cultivar":None,"productCode":None,"gtin":None},"status":"no_match","sourceUrl":None}))
reject("invented_manual_confidence",lambda x:x["fields"]["commonName"]["candidates"][0]["provenance"].update(confidence={"value":1,"scale":"0_to_1","metric":"invented"}))
reject("committed_with_unreviewed_field",lambda x:x["fields"].update(cultivar=review()),committed)
reject("committed_without_journal_photo",lambda x:x["commit"].update(journalPhotoIds=[]),committed)
reject("wrong_candidate_value_type",lambda x:x["fields"]["vendor"]["candidates"][0].update(value=50))
print("PASS",len(bad),"rejected malformed shape fixtures:",", ".join(bad))
