// Trimmed from rive-runtime d729d2a3 include/rive/generated/component_base.hpp (tests/kits/kitgen.test.ts).
namespace rive
{
class ComponentBase : public Core
{
public:
  static const uint16_t typeKey = 10;
  static const uint16_t namePropertyKey = 4;
  static const uint16_t parentIdPropertyKey = 5;

  bool deserialize(uint16_t propertyKey, BinaryReader& reader) override
  {
    switch (propertyKey)
    {
      case namePropertyKey:
        m_Name = CoreStringType::deserialize(reader);
        return true;
      case parentIdPropertyKey:
        m_ParentId = CoreIdType::runtimeDeserialize(reader);
        return true;
    }
    return false;
  }
};
} // namespace rive
