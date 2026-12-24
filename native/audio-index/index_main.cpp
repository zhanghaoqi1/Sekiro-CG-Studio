#include "fmod/fev/fev_reader.h"
#include <iostream>
#include <iterator>
#include <functional>
#include <cmath>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif
using namespace lu::assets;
std::string quote(const std::string& s){std::string out="\"";const char*h="0123456789abcdef";for(unsigned char c:s){if(c=='"'||c=='\\'){out+='\\';out+=c;}else if(c<32){out+="\\u00";out+=h[c>>4];out+=h[c&15];}else out+=c;}return out+'"';}
int main(){try{
#ifdef _WIN32
 _setmode(_fileno(stdin),_O_BINARY);
#endif
 std::vector<uint8_t> bytes;char chunk[65536];while(std::cin.read(chunk,sizeof(chunk))||std::cin.gcount()){bytes.insert(bytes.end(),chunk,chunk+std::cin.gcount());if(bytes.size()>128*1024*1024)throw std::runtime_error("FEV exceeds128MB");}
 const auto f=fev_parse(bytes);bool first=true;std::cout<<"{\"version\":1,\"project\":"<<quote(f.project_name)<<",\"banks\":[";for(size_t i=0;i<f.banks.size();i++){if(i)std::cout<<',';std::cout<<quote(f.banks[i].name);}std::cout<<"],\"events\":[";
 std::function<void(const FevEventGroup&,std::string)> group=[&](const auto& g,std::string parent){parent+='/'+g.name;for(const auto&e:g.events){if(!first)std::cout<<',';first=false;std::cout<<"{\"name\":"<<quote(e.name)<<",\"path\":"<<quote(parent+'/'+e.name)<<",\"layers\":"<<e.layers.size()<<",\"waves\":[";bool fw=true;for(const auto&l:e.layers)for(const auto&i:l.sound_instances){if(i.sound_definition_index>=f.sound_definitions.size())throw std::runtime_error("sound definition index out of range");const auto&sd=f.sound_definitions[i.sound_definition_index];for(const auto&w:sd.waveforms){if(auto*p=std::get_if<FevWavetableParams>(&w.params)){if(!fw)std::cout<<',';fw=false;std::cout<<"{\"bank\":"<<quote(p->bank_name)<<",\"filename\":"<<quote(p->filename)<<",\"weight\":"<<w.weight<<",\"soundDefinition\":"<<quote(sd.name)<<'}';}}}std::cout<<"]}";}for(const auto&s:g.subgroups)group(s,parent);};
 for(const auto&g:f.event_groups)group(g,f.project_name);std::cout<<"]}\n";return 0;
 }catch(const std::exception&e){std::cerr<<e.what()<<'\n';return 1;}}
