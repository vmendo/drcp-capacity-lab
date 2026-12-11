-- Independent of assessment tables and snapshots. No fixture rows on install.
create table if not exists cap_lab_run (
 id number generated always as identity primary key,
 run_key varchar2(160) not null unique, title varchar2(120) not null,
 notes varchar2(1500), created_at timestamp default sys_extract_utc(systimestamp) not null,
 config_doc clob not null check(config_doc is json),
 result_doc clob not null check(result_doc is json), archive_blob blob not null
);
create or replace procedure cap_lab_upload(p_data clob,p_name varchar2,p_notes varchar2) is
 z blob; dirs apex_zip.t_dir_entries; f varchar2(32767); total number:=0;
 m json_object_t; c json_object_t; r json_object_t; b blob; cd clob; rd clob; k number;
 stage varchar2(60):='decode'; run_id varchar2(160);
 procedure ck(ok boolean,msg varchar2) is begin if ok is null or not ok then raise_application_error(-20105,msg);end if;end;
 procedure fail(msg varchar2) is begin apex_json.open_object;apex_json.write('problem',msg);apex_json.close_object;end;
begin
 ck(length(trim(p_name)) between 1 and 120 and nvl(length(p_notes),0)<=1500,'Enter a name (1–120 characters) and shorter comments.');
 ck(dbms_lob.getlength(p_data) between 32 and 2800000,'ZIP must be at most 2 MiB.');
 z:=apex_web_service.clobbase642blob(p_data);
 stage:='directory';dirs:=apex_zip.get_dir_entries(z,p_only_files=>false);
 ck(dirs.count=6 and dirs.exists('manifest.json'),'Expected six files including manifest.json.');
 f:=dirs.first;
 while f is not null loop
  ck(f in ('config.json','result.json','samples.json','requests.json','README.md','manifest.json'),'Unexpected ZIP member.');
  ck(dirs(f).uncompressed_length between 1 and 8388608,'ZIP member exceeds limit.');
  total:=total+dirs(f).uncompressed_length;f:=dirs.next(f);
 end loop;
 ck(total<=16777216,'ZIP expands beyond 16 MiB.');
 stage:='manifest';m:=json_object_t.parse(apex_zip.get_file_content(z,dirs('manifest.json')));
 ck(m.get_size=5,'Invalid checksum manifest.');
 f:=dirs.first;
 while f is not null loop
  if f<>'manifest.json' then
   stage:=f;b:=apex_zip.get_file_content(z,dirs(f));
   ck(lower(rawtohex(dbms_crypto.hash(b,dbms_crypto.hash_sh256)))=m.get_string(f),'SHA-256 mismatch.');
   if f='config.json' then c:=json_object_t.parse(b);cd:=c.to_clob;
   elsif f='result.json' then r:=json_object_t.parse(b);rd:=r.to_clob;end if;
  end if;
  f:=dirs.next(f);
 end loop;
 ck(c.get_number('schema_version')=1 and r.get_number('schema_version')=1 and c.get_number('recipe_version')=1,'Unsupported bundle version.');
 ck(c.get_string('run_id')=r.get_string('run_id') and length(c.get_string('run_id'))<=160,'Inconsistent run identifiers.');
 ck(c.get_string('mode') in ('dedicated','drcp') and c.get_string('mode')=r.get_string('mode') and r.get_string('status')='complete','Incomplete run or inconsistent mode.');
 ck(c.get_string('recipe') in ('load','identity') and c.get_number('replicas')>0 and c.get_number('connections_per_replica')>0,'Invalid recipe or topology.');
 if c.get_string('recipe')='identity' then ck(r.get_array('turns').get_size>0,'Missing identity observations.');
 else ck(r.get_number('offered')>0 and r.get_number('completed')>=0 and r.get_number('errors')>=0 and r.get_number('throughput_rps')>=0,'Missing load results.');end if;
 stage:='storage';run_id:=c.get_string('run_id');
 insert into cap_lab_run(run_key,title,notes,config_doc,result_doc,archive_blob)
 values(run_id,trim(p_name),p_notes,cd,rd,z) returning id into k;
 apex_json.open_object;apex_json.write('id',k);apex_json.close_object;
exception when dup_val_on_index then fail('This execution is already registered.');
 when others then fail(case when sqlcode=-20105 then substr(sqlerrm,12) else 'Invalid ZIP or unsupported JSON payload ('||stage||', '||sqlcode||').' end);
end;
/
