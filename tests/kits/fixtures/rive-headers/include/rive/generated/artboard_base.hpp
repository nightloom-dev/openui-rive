// Trimmed from rive-runtime d729d2a3 include/rive/generated/artboard_base.hpp (parent shortened to Component).
namespace rive
{
class ArtboardBase : public Component
{
public:
  static const uint16_t typeKey = 1;
  static const uint16_t originXPropertyKey = 11;

  bool deserialize(uint16_t propertyKey, BinaryReader& reader) override
  {
    switch (propertyKey)
    {
      case originXPropertyKey:
        m_OriginX = CoreDoubleType::deserialize(reader);
        return true;
    }
    return Component::deserialize(propertyKey, reader);
  }
};
} // namespace rive
